const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

class Element {
    constructor(tag) {
        this.tagName = tag;
        this.children = [];
        this.style = {};
        this.attributes = {};
        this.className = "";
        this.isConnected = false;
        this.classList = {
            contains: name => this.className.split(/\s+/).includes(name),
            add: name => {
                if (!this.classList.contains(name)) this.className += ` ${name}`;
            },
            remove: name => {
                this.className = this.className.split(/\s+/).filter(item => item !== name).join(" ");
            },
            toggle: (name, force) => {
                const add = force === undefined ? !this.classList.contains(name) : force;
                if (add) this.classList.add(name);
                else this.classList.remove(name);
                return add;
            }
        };
    }
    appendChild(child) { this.children.push(child); child.isConnected = true; return child; }
    attachShadow() { this.shadowRoot = new Element("shadow"); return this.shadowRoot; }
    replaceChildren() { this.children = []; }
    setAttribute(name, value) { this.attributes[name] = value; }
    addEventListener() {}
    querySelector(selector) { return this.children.find(child => child.tagName === selector) || null; }
    remove() { this.isConnected = false; }
}

test("publisher banner highlights matching tags, including after saving, and clears stale highlights", async () => {
    const apiSource = read("scripts/api/tiddlywiki-api.js");
    const api = await import(`data:text/javascript;base64,${Buffer.from(apiSource).toString("base64")}`);
    const parseStringArray = api.Tiddlywiki().parseStringArray;
    let tiddler;
    let filterCalls = 0;
    let onSaved;
    let onTagged;
    let iconContainer;
    const tw = {
        parseStringArray,
        getTiddlerByDOI: async () => tiddler,
        getTiddlers: async filter => {
            filterCalls++;
            assert.equal(filter, "[tag[Domain]]");
            return [{ title: "Climate Change" }];
        }
    };
    const icon = {
        setContainer: container => { iconContainer = container; },
        openTwItem: () => iconContainer.appendChild(new Element("a")),
        addDefaultTags: (title, container, api, callback) => {
            assert.equal(title, tiddler.title);
            assert.equal(api, tw);
            onTagged = callback;
        },
        saveTwItem: (doi, container, api, callback) => { onSaved = callback; },
        copyTwCitation() {},
        scholarSearchDOI() {},
        publisherByDOI() {}
    };
    const document = {
        body: new Element("body"),
        createElement: tag => new Element(tag),
        getElementById: () => null
    };
    const context = {
        document,
        window: {
            location: { href: "https://example.com/article" },
            setTimeout: () => 1,
            requestAnimationFrame: callback => callback(),
            getComputedStyle: () => ({ paddingLeft: "0", paddingRight: "0", borderLeftWidth: "0", borderRightWidth: "0" })
        },
        chrome: { runtime: { getURL: value => value } },
        fetch: async () => ({ text: async () => read("styles/bibtex.css") }),
        Icon: () => icon,
        Zotero: () => ({ searchItemsByDOI: async () => null }),
        dragElement: () => {},
        clearTimeout: () => {},
        console
    };
    vm.createContext(context);
    vm.runInContext(read("scripts/utils.js"), context);
    context.dynamicLoadScript = async script => script.includes("tiddlywiki-api") ? { Tiddlywiki: () => tw } : {};
    context.dragElement = () => {};
    vm.runInContext(read("scripts/banner.js"), context);
    const banner = await context.Banner({ tiddlywikihost: "http://localhost:8080", highlighttags: "[tag[Domain]]" });

    await banner.publisher("10.1234/example");
    assert.equal(filterCalls, 0);
    tiddler = { title: "Publication", tags: "Other [[Climate Change]]" };
    await onSaved();
    const panel = banner.container().shadowRoot.children[1];
    const toggle = panel.children[0];
    assert.equal(filterCalls, 1);
    assert.equal(toggle.classList.contains("tw-highlight"), true);
    assert.match(toggle.attributes["aria-label"], /highlighted/);
    assert.equal(iconContainer.children[0].classList.contains("tw-highlight"), true);

    tiddler = { title: "Other", tags: ["Climate Change Extended"] };
    await onTagged();
    assert.equal(filterCalls, 1);
    assert.equal(toggle.classList.contains("tw-highlight"), false);
    assert.doesNotMatch(toggle.attributes["aria-label"], /highlighted/);
    assert.equal(iconContainer.children[0].classList.contains("tw-highlight"), false);
});
