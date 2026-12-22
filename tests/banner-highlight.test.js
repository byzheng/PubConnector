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
            add: (...names) => {
                for (const name of names) {
                    if (!this.classList.contains(name)) this.className += ` ${name}`;
                }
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
    contains(element) { return this === element || this.children.some(child => child.contains(element)); }
    get offsetWidth() {
        if (this.className === "tw-banner-grip") return 20;
        if (this.classList.contains("tw-banner-shell")) return parseFloat(this.style.width) || 44;
        return 0;
    }
    get offsetHeight() { return 0; }
    remove() { this.isConnected = false; }
}

async function setupPublisherBanner({ children = [], defaulttags = "Reading", deferAnimationFrames = false, hasTiddler = true } = {}) {
    let tagToggles = 0;
    const messages = [];
    let time = 0;
    let nextTimer = 1;
    const timers = new Map();
    const animationFrames = [];
    const setTimer = (callback, delay) => {
        const id = nextTimer++;
        timers.set(id, { callback, at: time + delay });
        return id;
    };
    const clearTimer = id => timers.delete(id);
    const document = {
        body: new Element("body"),
        createElement: tag => new Element(tag),
        getElementById: id => document.body.children.find(child => child.id === id)
    };
    const tw = {
        getTiddlerByDOI: async () => hasTiddler ? { title: "Publication", tags: [] } : null,
        parseStringArray: value => Array.isArray(value) ? value : value.split(/\s+/).filter(Boolean),
        toggleDefaultTags: async () => {
            tagToggles++;
            return { removed: false, tags: ["Reading"] };
        }
    };
    const context = {
        document,
        window: {
            location: { href: "https://example.com/article" },
            setTimeout: setTimer,
            requestAnimationFrame: callback => {
                if (deferAnimationFrames) animationFrames.push(callback);
                else callback();
            },
            getComputedStyle: () => ({ paddingLeft: "0", paddingRight: "0", borderLeftWidth: "0", borderRightWidth: "0", columnGap: "5.6px" })
        },
        chrome: { runtime: { getURL: value => value, sendMessage: message => { messages.push(message); } } },
        fetch: async () => ({ text: async () => read("styles/bibtex.css") }),
        dynamicLoadScript: async script => script.includes("tiddlywiki-api") ? { Tiddlywiki: () => tw } : {},
        Zotero: () => ({
            searchItemsByDOI: async () => ({ data: { key: "ITEM" } }),
            getItemKey: item => item.data.key || null,
            children: async () => children
        }),
        getHighlightTags: async () => new Set(),
        dragElement: () => {},
        setTimeout: setTimer,
        clearTimeout: clearTimer,
        URL,
        console
    };
    vm.createContext(context);
    vm.runInContext(read("scripts/icon.js"), context);
    vm.runInContext(read("scripts/banner.js"), context);
    const banner = await context.Banner({ tiddlywikihost: "http://localhost:8080", defaulttags });
    await banner.publisher("10.1234/example");
    const content = () => banner.container().shadowRoot.children[1].children[2];
    return {
        banner, content, messages, tagToggles: () => tagToggles,
        flushAnimationFrames: () => {
            for (const callback of animationFrames.splice(0)) callback();
        },
        advanceTime: ms => {
            time += ms;
            for (const [id, timer] of timers) {
                if (timer.at <= time) {
                    timers.delete(id);
                    timer.callback();
                }
            }
        }
    };
}

test("expansion starts at the collapsed width before measuring the full banner", async () => {
    const env = await setupPublisherBanner({ deferAnimationFrames: true });
    const panel = env.banner.container().shadowRoot.children[1];
    env.content().scrollWidth = 160;
    panel.children[1].events.click({ preventDefault() {}, stopPropagation() {}, detail: 1 });
    assert.equal(panel.style.width, "44px");
    env.flushAnimationFrames();
    assert.equal(panel.style.width, "188px");
});

test("hover expands the banner after 150 ms and cancels when the pointer leaves", async () => {
    const env = await setupPublisherBanner();
    const panel = env.banner.container().shadowRoot.children[1];
    panel.events.mouseenter();
    env.advanceTime(100);
    panel.events.mouseleave();
    env.advanceTime(100);
    assert.equal(panel.classList.contains("tw-banner-collapsed"), true);

    panel.events.mouseenter();
    env.advanceTime(149);
    assert.equal(panel.classList.contains("tw-banner-collapsed"), true);
    env.advanceTime(1);
    assert.equal(panel.classList.contains("tw-banner-collapsed"), false);
    panel.events.mouseleave();
    env.advanceTime(999);
    assert.equal(panel.classList.contains("tw-banner-collapsed"), false);
    env.advanceTime(1);
    assert.equal(panel.classList.contains("tw-banner-collapsed"), true);
});

test("activation expands immediately and pending hover is cancelled on activation or removal", async () => {
    const env = await setupPublisherBanner();
    const panel = env.banner.container().shadowRoot.children[1];
    const toggle = panel.children[1];
    panel.events.mouseenter();
    env.advanceTime(50);
    toggle.events.click({ preventDefault() {}, stopPropagation() {}, detail: 1 });
    assert.equal(panel.classList.contains("tw-banner-collapsed"), false);
    panel.events.mouseleave();
    env.advanceTime(1000);
    assert.equal(panel.classList.contains("tw-banner-collapsed"), true);

    panel.events.mouseenter();
    env.banner.remove();
    env.advanceTime(150);
    assert.equal(panel.classList.contains("tw-banner-collapsed"), true);
});

test("returning to a banner with floating actions cancels its delayed collapse", async () => {
    const env = await setupPublisherBanner();
    const panel = env.banner.container().shadowRoot.children[1];
    panel.children[1].events.click({ preventDefault() {}, stopPropagation() {}, detail: 1 });
    panel.events.mouseleave();
    env.advanceTime(700);
    panel.events.mouseenter();
    env.advanceTime(300);
    assert.equal(panel.classList.contains("tw-banner-collapsed"), false);
});

test("a banner without floating actions retains the shorter exit delay", async () => {
    const env = await setupPublisherBanner({ hasTiddler: false, defaulttags: "" });
    const panel = env.banner.container().shadowRoot.children[1];
    panel.children[1].events.click({ preventDefault() {}, stopPropagation() {}, detail: 1 });
    panel.events.mouseleave();
    env.advanceTime(200);
    assert.equal(panel.classList.contains("tw-banner-collapsed"), true);
});

test("losing focus gives floating actions the same grace period", async () => {
    const env = await setupPublisherBanner();
    const panel = env.banner.container().shadowRoot.children[1];
    panel.matches = () => false;
    panel.children[1].events.click({ preventDefault() {}, stopPropagation() {}, detail: 1 });
    panel.events.focusout({ target: env.content(), relatedTarget: null });
    env.advanceTime(999);
    assert.equal(panel.classList.contains("tw-banner-collapsed"), false);
    env.advanceTime(1);
    assert.equal(panel.classList.contains("tw-banner-collapsed"), true);
});

test("publisher groups the first available PDF and tag toggle under their primary icons", async () => {
    const pdf = key => ({ data: { key, contentType: "application/pdf" } });
    const env = await setupPublisherBanner({
        children: [{ data: { key: "NOTE", contentType: "text/plain" } }, pdf(null), pdf("PDF1"), pdf("PDF2")]
    });
    const [zotero, copy, , tiddlywiki] = env.content().children;
    assert.equal(env.content().children.length, 4);
    assert.equal(zotero.children.length, 2);
    assert.equal(zotero.children[0].attributes.href, "zotero://select/library/items/ITEM");
    assert.equal(zotero.children[1].attributes.href, "zotero://open-pdf/library/items/PDF1");
    assert.equal(zotero.children[1].attributes["aria-label"], "Open Zotero PDF");
    assert.equal(zotero.children[1].classList.contains("tw-secondary-action"), true);
    assert.equal(copy.classList.contains("tw-copy-control"), true);
    assert.equal(copy.children[1].classList.contains("tw-copy-title"), true);
    assert.equal(tiddlywiki.children.length, 2);
    assert.equal(tiddlywiki.children[1].attributes["aria-label"], "Toggle default tags");
    assert.equal(tiddlywiki.children[1].classList.contains("tw-secondary-action"), true);
    assert.equal(env.banner.container().shadowRoot.children[1].classList.contains("tw-banner-has-floating-actions"), true);

    tiddlywiki.children[0].events.click({ preventDefault() {} });
    assert.equal(env.messages[0].method, "open_tiddler");
    await tiddlywiki.children[1].events.click();
    assert.equal(env.tagToggles(), 1);
    assert.equal(env.messages.length, 1);
    assert.equal(env.content().children[3].children.length, 2);
});

test("publisher omits secondary actions when no PDF or default tags are available", async () => {
    const env = await setupPublisherBanner({ children: [{ data: { key: "NOTE", contentType: "text/plain" } }], defaulttags: "" });
    const [zotero, , , tiddlywiki] = env.content().children;
    assert.equal(zotero.children.length, 1);
    assert.equal(tiddlywiki.children.length, 1);
    assert.equal(env.banner.container().shadowRoot.children[1].classList.contains("tw-banner-has-floating-actions"), true);
});

test("a Zotero PDF floats even when no TiddlyWiki item exists", async () => {
    const env = await setupPublisherBanner({
        hasTiddler: false,
        defaulttags: "",
        children: [{ data: { key: "PDF1", contentType: "application/pdf" } }]
    });
    const panel = env.banner.container().shadowRoot.children[1];
    assert.equal(env.content().children[0].children[1].classList.contains("tw-secondary-action"), true);
    assert.equal(panel.classList.contains("tw-banner-has-floating-actions"), true);

    const withoutPdf = await setupPublisherBanner({ hasTiddler: false, defaulttags: "" });
    assert.equal(withoutPdf.banner.container().shadowRoot.children[1].classList.contains("tw-banner-has-floating-actions"), false);
});

test("the save-with-tags action floats when no TiddlyWiki item or Zotero PDF exists", async () => {
    const env = await setupPublisherBanner({ hasTiddler: false });
    const panel = env.banner.container().shadowRoot.children[1];
    const save = env.content().children[3];
    assert.equal(save.classList.contains("tw-save-control"), true);
    assert.equal(save.children[1].classList.contains("tw-save-default-tags"), true);
    assert.equal(panel.classList.contains("tw-banner-has-floating-actions"), true);
});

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
        openTwItem: (title, container) => (container || iconContainer).appendChild(new Element("a")),
        addDefaultTags: (title, container, api, callback) => {
            assert.equal(title, tiddler.title);
            assert.equal(api, tw);
            onTagged = callback;
            return container.appendChild(new Element("button"));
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
    assert.equal(iconContainer.children[0].children[0].classList.contains("tw-highlight"), true);
    assert.equal(iconContainer.children[0].children[1].classList.contains("tw-secondary-action"), true);

    tiddler = { title: "Other", tags: ["Climate Change Extended"] };
    await onTagged();
    assert.equal(filterCalls, 1);
    assert.equal(toggle.classList.contains("tw-highlight"), false);
    assert.doesNotMatch(toggle.attributes["aria-label"], /highlighted/);
    assert.equal(iconContainer.children[0].children[0].classList.contains("tw-highlight"), false);
    assert.equal(panel.classList.contains("tw-banner-has-floating-actions"), true);

    tiddler = undefined;
    await banner.publisher("10.1234/example");
    assert.equal(panel.classList.contains("tw-banner-has-floating-actions"), false);
});

test("publisher banner is not displayed empty while the initial item lookup is pending", async () => {
    let finishTiddlerLookup;
    let finishZoteroLookup;
    let markZoteroStarted;
    let expandOnHover;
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
            setTimeout: (callback, delay) => { if (delay === 150) expandOnHover = callback; return 1; },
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
    assert.equal(panel.classList.contains("tw-banner-collapsed"), true);
    expandOnHover();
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
