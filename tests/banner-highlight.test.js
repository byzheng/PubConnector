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
        this.events = {};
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
    addEventListener(name, callback) { this.events[name] = callback; }
    querySelector(selector) { return this.children.find(child => child.tagName === selector) || null; }
    get offsetWidth() { return this.className === "tw-banner-grip" ? 20 : 0; }
    get offsetHeight() { return 0; }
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
            getComputedStyle: () => ({ paddingLeft: "0", paddingRight: "0", borderLeftWidth: "0", borderRightWidth: "0", columnGap: "5.6px" })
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
    const panel = banner.container().shadowRoot.children[1];
    const toggle = panel.children[1];
    assert.equal(panel.classList.contains("tw-banner-collapsed"), true);
    let focused = false;
    iconContainer.querySelector = () => ({ focus: () => { focused = true; } });
    toggle.events.click({ preventDefault() {}, stopPropagation() {}, detail: 0 });
    assert.equal(focused, true);
    assert.equal(panel.classList.contains("tw-banner-collapsed"), false);
    panel.classList.add("tw-banner-collapsed");
    toggle.events.click({ preventDefault() {}, stopPropagation() {}, detail: 1 });
    assert.equal(panel.classList.contains("tw-banner-collapsed"), false);
    tiddler = { title: "Publication", tags: "Other [[Climate Change]]" };
    await onSaved();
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

test("publisher banner is not displayed empty while the initial item lookup is pending", async () => {
    let finishTiddlerLookup;
    let finishZoteroLookup;
    let markZoteroStarted;
    const zoteroStarted = new Promise(resolve => { markZoteroStarted = resolve; });
    const tiddlerLookup = new Promise(resolve => { finishTiddlerLookup = resolve; });
    const zoteroLookup = new Promise(resolve => { finishZoteroLookup = resolve; });
    let iconContainer;
    const icon = {
        setContainer: container => {
            iconContainer = container;
            Object.defineProperty(container, "scrollWidth", { get: () => container.children.length * 50 });
        },
        saveTwItem: () => iconContainer.appendChild(new Element("a")),
        scholarSearchDOI: () => iconContainer.appendChild(new Element("a")),
        publisherByDOI: () => iconContainer.appendChild(new Element("a"))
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
            getComputedStyle: () => ({ paddingLeft: "0", paddingRight: "0", borderLeftWidth: "0", borderRightWidth: "0", columnGap: "5.6px" }),
            innerWidth: 1000,
            innerHeight: 800
        },
        chrome: { runtime: { getURL: value => value } },
        fetch: async () => ({ text: async () => read("styles/bibtex.css") }),
        Icon: () => icon,
        Zotero: () => ({ searchItemsByDOI: () => { markZoteroStarted(); return zoteroLookup; } }),
        dragElement: () => {},
        clearTimeout: () => {},
        console
    };
    vm.createContext(context);
    vm.runInContext(read("scripts/utils.js"), context);
    context.dynamicLoadScript = async script => script.includes("tiddlywiki-api") ? {
        Tiddlywiki: () => ({ getTiddlerByDOI: () => tiddlerLookup })
    } : {};
    vm.runInContext(read("scripts/banner.js"), context);
    const banner = await context.Banner({ tiddlywikihost: "http://localhost:8080" });
    const rendering = banner.publisher("10.1234/example");
    assert.equal(banner.container(), undefined);
    assert.equal(document.body.children.length, 0);

    finishTiddlerLookup(null);
    await zoteroStarted;
    const panel = banner.container().shadowRoot.children[1];
    const grip = panel.children[0];
    assert.equal(grip.className, "tw-banner-grip");
    assert.equal(grip.title, "Drag to move banner");
    assert.equal(iconContainer.children.length, 3);
    panel.events.mouseenter();
    assert.equal(panel.classList.contains("tw-banner-collapsed"), false);
    assert.equal(panel.style.width, "178px");
    const container = banner.container();
    container.offsetTop = 20;
    container.offsetLeft = 100;
    container.onmousedown({ target: { closest: () => null }, clientX: 100, clientY: 20, preventDefault() {} });
    document.onmousemove({ clientX: 120, clientY: 30, preventDefault() {} });
    assert.equal(container.style.left, "120px");
    assert.equal(container.style.top, "30px");
    document.onmouseup();
    assert.equal(document.onmousemove, null);
    finishZoteroLookup(null);
    await rendering;
});
