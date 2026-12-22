const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

function createPublisher(response, document) {
    const requests = [];
    const banners = [];
    const context = {
        URL,
        console,
        window: { location: { href: "https://publisher.example/article", protocol: "https:" } },
        document,
        chrome: {
            runtime: {
                sendMessage: (request, callback) => {
                    requests.push(request);
                    callback(response);
                }
            }
        },
        Banner: async () => ({
            remove() {},
            publisher: async doi => banners.push(doi),
            tiddler: () => null
        }),
        crossrefWorks: async () => null
    };
    vm.createContext(context);
    vm.runInContext(read("scripts/helper.js").replace(/export /g, ""), context);
    vm.runInContext(read("scripts/api/tiddlywiki-api.js").replace("export function Tiddlywiki", "function Tiddlywiki"), context);
    context.dynamicLoadScript = async file => file.includes("tiddlywiki-api")
        ? { Tiddlywiki: context.Tiddlywiki }
        : { getDOI: context.getDOI, delay: async () => {} };
    vm.runInContext(read("scripts/publisher.js"), context);
    return { context, requests, banners };
}

test("publisher fetches host selectors once and uses them across DOI retries", async () => {
    let attempts = 0;
    const queried = [];
    const document = {
        querySelector: selector => {
            queried.push(selector);
            if (selector === ".host-selector" && ++attempts === 2) {
                return {
                    getAttribute: name => name === "href" ? "https://doi.org/10.1234/EXAMPLE" : null,
                    textContent: ""
                };
            }
            return null;
        },
        querySelectorAll: () => []
    };
    const { context, requests, banners } = createPublisher({
        success: true,
        data: { status: "success", code: 200, selectors: [".not-present", ".host-selector"] }
    }, document);
    const publisher = await context.Publisher({ tiddlywikihost: "https://wiki.example" });
    await publisher.execute();

    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, "https://wiki.example/literature/doi-selectors");
    assert.equal(requests[0].method, "GET");
    assert.deepEqual(queried, [".not-present", ".host-selector", ".not-present", ".host-selector"]);
    assert.deepEqual(banners, ["10.1234/example"]);
});

test("host selectors can extract a DOI from element text", () => {
    const { context } = createPublisher(null, {
        querySelector: selector => selector === ".doi-text"
            ? { getAttribute: () => null, textContent: " DOI: 10.5678/TEXT " }
            : null
    });
    assert.equal(context.getDOI([".doi-text"]), "10.5678/text");
});

test("publisher rejects failed and malformed selector responses", async () => {
    for (const response of [
        { success: false, error: "Host unavailable" },
        { success: true, data: { status: "error", code: 200, selectors: [".doi"] } },
        { success: true, data: { status: "success", code: 200, selectors: [null] } }
    ]) {
        const { context, requests, banners } = createPublisher(response, {
            querySelector: () => assert.fail("Invalid selectors must not be used")
        });
        const publisher = await context.Publisher({ tiddlywikihost: "http://localhost:8080" });
        await assert.rejects(publisher.execute());
        assert.equal(requests.length, 1);
        assert.deepEqual(banners, []);
    }
});

test("publisher reference actions preserve links, include publisher links, and avoid duplicates", async () => {
    class Element {
        constructor(tag) {
            this.tagName = tag.toUpperCase();
            this.children = [];
            this.dataset = {};
            this.attributes = {};
            this.events = {};
            const classes = new Set();
            this.classList = {
                add: (...names) => names.forEach(name => classes.add(name)),
                remove: (...names) => names.forEach(name => classes.delete(name)),
                contains: name => classes.has(name)
            };
        }
        appendChild(child) {
            child.parentElement = this;
            this.children.push(child);
            return child;
        }
        insertBefore(child, next) {
            child.parentElement = this;
            const index = this.children.indexOf(next);
            this.children.splice(index < 0 ? this.children.length : index, 0, child);
            return child;
        }
        remove() {
            const siblings = this.parentElement.children;
            siblings.splice(siblings.indexOf(this), 1);
        }
        setAttribute(name, value) { this.attributes[name] = value; }
        getAttribute(name) { return this.attributes[name]; }
        hasAttribute(name) { return Object.hasOwn(this.attributes, name); }
        removeAttribute(name) { delete this.attributes[name]; }
        querySelector() { return null; }
        addEventListener(name, callback) { this.events[name] = callback; }
        get firstElementChild() { return this.children[0]; }
        get nextElementSibling() {
            const siblings = this.parentElement.children;
            return siblings[siblings.indexOf(this) + 1] || null;
        }
        get nextSibling() { return this.nextElementSibling; }
    }

    const body = new Element("body");
    const citations = ["#ref-1", "#ref-1", "#ref-2"].map(href => {
        const link = new Element("a");
        link.setAttribute("href", href);
        body.appendChild(link);
        return link;
    });
    const references = [new Element("li"), new Element("li")];
    references.forEach(reference => {
        reference.outerHTML = "<li>Reference</li>";
        body.appendChild(reference);
    });
    const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
    const document = {
        createElement: tag => new Element(tag),
        querySelector: selector => selector.includes('p[id="ref-1"]') ? references[0] : references[1],
        querySelectorAll: selector => {
            if (selector.startsWith(".tw-reference-anchor")) {
                return descendants(body).filter(element => ["tw-reference-anchor", "tw-icon", "tw-icon-tiny", "tw-tag"]
                    .some(name => element.classList.contains(name)));
            }
            if (selector === "[data-tw-reference-tabindex]") {
                return descendants(body).filter(element => element.hasAttribute("data-tw-reference-tabindex"));
            }
            if (selector === ".tw-reference-matched") {
                return descendants(body).filter(element => element.classList.contains("tw-reference-matched"));
            }
            return citations;
        }
    };
    const messages = [];
    let failLookup = false;
    let hasMatch = true;
    const tw = {
        getDOISelectors: async () => [],
        getTiddlers: async filter => {
            if (failLookup) throw new Error("TiddlyWiki unavailable");
            return hasMatch && filter.includes("10.1111/matched") ? [{ title: "Matched publication" }] : [];
        }
    };
    const context = {
        URL, console, document,
        window: { location: { href: "https://link.springer.com/article/example" } },
        chrome: { runtime: {
            getURL: value => value,
            sendMessage: message => messages.push(message)
        } },
        dynamicLoadScript: async file => file.includes("tiddlywiki-api")
            ? { Tiddlywiki: () => tw }
            : { getDOI: () => "10.9999/current", extractDOIs: () => [] },
        Banner: async () => ({ remove() {}, publisher: async () => {}, tiddler: () => null }),
        extractScopusEID: () => null,
        crossrefWorks: async () => ({ message: { reference: [
            { key: "reference-1", DOI: "10.1111/matched" },
            { key: "reference-2", DOI: "10.2222/missing" }
        ] } })
    };
    vm.createContext(context);
    vm.runInContext(read("scripts/icon.js"), context);
    vm.runInContext(read("scripts/publisher.js"), context);
    const publisher = await context.Publisher({ tiddlywikihost: "https://wiki.example" });
    const actionsFor = target => target.tagName === "A"
        ? target.nextElementSibling.firstElementChild.children
        : target.children.find(child => child.classList.contains("tw-reference-anchor")).firstElementChild.children;

    for (let run = 0; run < 2; run++) {
        await publisher.execute();
        assert.equal(citations[0].parentElement, body);
        assert.equal(citations[0].getAttribute("href"), "#ref-1");
        assert.equal(references[0].getAttribute("tabindex"), "0");
        assert.equal(citations[0].classList.contains("tw-reference-matched"), true);
        assert.equal(citations[1].classList.contains("tw-reference-matched"), true);
        assert.equal(citations[2].classList.contains("tw-reference-matched"), false);
        assert.equal(references[0].classList.contains("tw-reference-matched"), false);
        for (const target of [citations[0], citations[1], references[0]]) {
            const actions = actionsFor(target);
            assert.deepEqual(actions.map(action => action.dataset.kind), ["publisher", "tiddlywiki"]);
            assert.equal(actions[0].href, "https://doi.org/10.1111/matched");
            assert.equal(actions[1].attributes["aria-label"], "Open TiddlyWiki item: Matched publication");
        }
        for (const target of [citations[2], references[1]]) {
            const actions = actionsFor(target);
            assert.deepEqual(actions.map(action => action.dataset.kind), ["publisher"]);
            assert.equal(actions[0].href, "https://doi.org/10.2222/missing");
        }
    }
    actionsFor(citations[0])[1].events.click({ preventDefault() {} });
    assert.equal(messages[0].method, "open_tiddler");
    assert.equal(messages[0].tiddler, "Matched publication");

    hasMatch = false;
    await publisher.execute();
    assert.equal(citations[0].classList.contains("tw-reference-matched"), false);
    assert.deepEqual(actionsFor(citations[0]).map(action => action.dataset.kind), ["publisher"]);

    failLookup = true;
    await assert.rejects(publisher.execute(), /TiddlyWiki unavailable/);
    assert.deepEqual(actionsFor(citations[0]).map(action => action.dataset.kind), ["publisher"]);
});
