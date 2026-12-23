const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const flush = () => new Promise(resolve => setImmediate(resolve));

function result(doi) {
    const classes = new Set();
    const item = {
        doi,
        isConnected: true,
        icons: [],
        classes,
        classList: {
            add: name => classes.add(name),
            remove: name => classes.delete(name)
        },
        querySelector(selector) {
            if (selector === ".result-doi-link") return this.doi ? { textContent: this.doi } : null;
            if (selector === ".result-title-wrap") return this;
            return null;
        },
        appendChild(icon) {
            this.icons.push(icon);
            icon.remove = () => { this.icons = this.icons.filter(entry => entry !== icon); };
        },
        contains(icon) { return this.icons.includes(icon); }
    };
    return item;
}

async function setup(items, lookup) {
    let notify;
    let observed;
    const errors = [];
    const calls = [];
    const context = {
        document: {
            body: {},
            querySelectorAll: selector => selector === ".results-container .result-item" ? items : []
        },
        MutationObserver: class {
            constructor(callback) { notify = callback; }
            observe(target, options) { observed = { target, options }; }
        },
        dynamicLoadScript: async () => ({ Tiddlywiki: () => ({
            getTiddlerByDOI: doi => { calls.push(doi); return lookup(doi); }
        }) }),
        Icon: () => ({ openTwItem: (title, target, size) => {
            const classes = new Set();
            return { tiddlerTitle: title, size, classes, classList: { add: name => classes.add(name) },
                setAttribute(name, value) { this[name] = value; } };
        } }),
        console: { error: (...args) => errors.push(args) }
    };
    vm.runInNewContext(read("scripts/openalex.js"), context);
    const openalex = await context.OpenAlex({ tiddlywikihost: "http://localhost:8080" });
    await openalex.execute();
    return { notify, observed, calls, errors };
}

test("OpenAlex adds icons only for DOI matches and handles dynamic results", async () => {
    const matched = result(" 10.1016/j.fcr.2020.107896 ");
    const unmatched = result("10.1234/unknown");
    const noDoi = result("");
    const items = [matched, unmatched, noDoi];
    const harness = await setup(items, async doi =>
        doi === "10.1234/unknown" ? undefined : { title: `Title ${doi}` });
    await flush();
    assert.deepEqual(harness.calls, ["10.1016/j.fcr.2020.107896", "10.1234/unknown"]);
    assert.equal(harness.observed.options.subtree, true);
    assert.equal(matched.icons[0].tiddlerTitle, "Title 10.1016/j.fcr.2020.107896");
    assert.equal(matched.icons[0].title, "Open saved TiddlyWiki item");
    assert.equal(matched.icons[0]["aria-label"], "Open saved TiddlyWiki item");
    assert.equal(matched.icons[0].size, "tw-svg-small");
    assert.equal(matched.classes.has("tw-openalex-match"), true);
    assert.equal(matched.icons[0].classes.has("tw-openalex-icon"), true);
    assert.equal(unmatched.icons.length, 0);
    assert.equal(unmatched.classes.has("tw-openalex-match"), false);
    assert.equal(noDoi.icons.length, 0);
    assert.equal(noDoi.classes.has("tw-openalex-match"), false);

    harness.notify();
    assert.equal(matched.icons.length, 1);
    assert.equal(harness.calls.length, 2);
    const added = result("10.1234/new");
    items.push(added);
    noDoi.doi = "10.1234/late";
    harness.notify();
    await flush();
    assert.equal(added.icons[0].tiddlerTitle, "Title 10.1234/new");
    assert.equal(noDoi.icons[0].tiddlerTitle, "Title 10.1234/late");
    matched.icons = [];
    harness.notify();
    assert.equal(matched.icons.length, 1);
    assert.equal(harness.calls.length, 4);
    matched.doi = "";
    harness.notify();
    assert.equal(matched.icons.length, 0);
    assert.equal(matched.classes.has("tw-openalex-match"), false);
});

test("OpenAlex ignores stale lookups and reports failed lookups", async () => {
    const item = result("10.1234/old");
    let resolveOld;
    const oldLookup = new Promise(resolve => { resolveOld = resolve; });
    const harness = await setup([item], doi => {
        if (doi === "10.1234/old") return oldLookup;
        if (doi === "10.1234/error") return Promise.reject(new Error("offline"));
        return Promise.resolve({ title: "New title" });
    });
    item.doi = "10.1234/new";
    resolveOld({ title: "Old title" });
    await flush();
    assert.equal(item.icons.length, 1);
    assert.equal(item.icons[0].tiddlerTitle, "New title");
    item.doi = "10.1234/error";
    harness.notify();
    await flush();
    assert.equal(item.icons.length, 0);
    assert.equal(item.classes.has("tw-openalex-match"), false);
    assert.equal(harness.errors.length, 1);
});

test("OpenAlex is registered as a content script and routed only on its works page", async () => {
    const manifest = JSON.parse(read("manifest.json"));
    assert.ok(manifest.content_scripts[0].js.includes("scripts/openalex.js"));
    async function route(hostname, pathname) {
        let selected;
        const context = {
            chrome: { storage: { sync: { get: (defaults, callback) => callback(defaults) } } },
            document: { readyState: "complete" },
            window: { location: { hostname, pathname, href: `https://${hostname}${pathname}` } },
            setTimeout: callback => callback(),
            OpenAlex: async () => ({ execute: async () => { selected = "openalex"; } }),
            Publisher: async () => ({ execute: async () => { selected = "publisher"; } }),
            context_menu: () => {}
        };
        vm.runInNewContext(read("scripts/content.js"), context);
        await flush();
        return selected;
    }
    assert.equal(await route("openalex.org", "/works"), "openalex");
    assert.equal(await route("openalex.org", "/authors"), "publisher");
    assert.equal(await route("other.org", "/works"), "publisher");
});
