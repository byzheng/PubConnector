const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

function element() {
    const classes = new Set();
    return {
        children: [],
        classes,
        classList: { add: (...names) => names.forEach(name => classes.add(name)) },
        appendChild(child) { this.children.push(child); }
    };
}

test("Scholar highlights icons using the titles returned by the configured filter", async () => {
    const apiSource = read("scripts/api/tiddlywiki-api.js");
    const api = await import(`data:text/javascript;base64,${Buffer.from(apiSource).toString("base64")}`);
    const parseStringArray = api.Tiddlywiki().parseStringArray;

    async function run(filter, resultTitles, itemTags, clickTags, clickIndex = 0, hasDefaultTags = true) {
        const icons = [];
        const actions = [];
        const items = itemTags.map((tags, index) => {
            const icon = { classes: new Set(), title: "", setAttribute(name, value) { this[name] = value; } };
            icon.classList = {
                toggle: (name, enabled) => enabled ? icon.classes.add(name) : icon.classes.delete(name)
            };
            icons.push(icon);
            const target = element();
            return {
                ...element(),
                dataset: { cid: String(index) },
                querySelector: selector => selector === "div.gs_fl, h3.gs_ora_tt"
                    ? target : null,
                querySelectorAll: () => []
            };
        });
        const filters = [];
        const tw = {
            parseStringArray,
            getTiddlers: async filter => {
                filters.push(filter);
                return resultTitles.map(title => ({ title }));
            },
            getTiddlerByFilter: async filter => {
                const index = Number(filter.match(/field:scholar-cid\[(.*?)\]/)[1]);
                if (itemTags[index] === null) return undefined;
                return { title: "Publication", tags: itemTags[index], "scholar-cites": "456" };
            },
            getTiddlerByDOI: async () => undefined
        };
        const context = {
            window: { location: { href: "https://scholar.google.com/scholar?q=test" } },
            URL,
            document: { querySelectorAll: () => items, createElement: element },
            dynamicLoadScript: async script => script.includes("tiddlywiki-api")
                ? { Tiddlywiki: () => tw } : { extractDOIs: () => [] },
            Hidden: () => ({ has: () => false, create: () => {} }),
            Icon: () => ({
                openTwItem: () => icons.shift(),
                addDefaultTags: (title, target, api, callback, size) => {
                    const button = hasDefaultTags ? element() : undefined;
                    if (button) target.appendChild(button);
                    actions.push({ title, target, api, callback, size, button });
                    return button;
                }
            }),
            setItemStyle: () => {}
        };
        vm.createContext(context);
        const loadScript = context.dynamicLoadScript;
        const setItemStyle = context.setItemStyle;
        vm.runInContext(read("scripts/utils.js"), context);
        context.dynamicLoadScript = loadScript;
        context.setItemStyle = setItemStyle;
        vm.runInContext(read("scripts/scholar.js"), context);
        const allIcons = [...icons];
        const scholar = await context.Scholar({ tiddlywikihost: "http://localhost:8080", highlighttags: filter });
        await scholar.execute();
        if (clickTags) {
            await actions[clickIndex].callback(clickTags);
        }
        return { filters, actions, icons: allIcons.map(icon => ({
            highlighted: icon.classes.has("tw-highlight"),
            title: icon.title,
            label: icon["aria-label"]
        })), matched: items.map(item => item.classes.has("tw-scholar-match")) };
    }

    const filter = "[[APSIM]taggingtree[]tag[Domain]]";
    const result = await run(filter, ["Reading", "To Read"], [
        ["Other", "To Read"], "Other [[To Read]]", "ReadingList", undefined, ["Reading"]
    ]);
    assert.deepEqual(result.filters, [filter]);
    assert.deepEqual(result.icons.map(icon => icon.highlighted), [true, true, false, false, true]);
    assert.equal(result.icons[0].title, "Open saved TiddlyWiki item (highlighted TiddlyWiki tag)");
    assert.equal(result.icons[0].label, result.icons[0].title);
    assert.deepEqual(result.matched, [true, true, true, true, true]);
    const unmatched = await run("", [], [null]);
    assert.deepEqual(unmatched.matched, [false]);
    const empty = await run("  ", ["Reading"], [["Reading"]]);
    assert.deepEqual(empty.filters, []);
    assert.equal(empty.icons[0].highlighted, false);
    const noMatches = await run(filter, [], [["Reading"]]);
    assert.equal(noMatches.icons[0].highlighted, false);
    const tagged = await run(filter, ["Reading"], [["Other"]], ["Reading"]);
    assert.equal(tagged.actions[0].title, "Publication");
    assert.equal(tagged.actions[0].size, "tw-svg-small");
    assert.equal(tagged.actions[0].target.classes.has("tw-secondary-control"), true);
    assert.equal(tagged.actions[0].target.classes.has("tw-scholar-control"), true);
    assert.equal(tagged.actions[0].target.classes.has("tw-scholar-has-default-tags"), true);
    assert.equal(tagged.actions[0].target.children[1], tagged.actions[0].button);
    assert.equal(tagged.actions[0].button.classes.has("tw-secondary-action"), true);
    const withoutTags = await run(filter, [], [["Other"]], undefined, 0, false);
    assert.equal(withoutTags.actions[0].target.children.length, 1);
    assert.equal(withoutTags.actions[0].target.classes.has("tw-scholar-has-default-tags"), false);
    assert.equal(withoutTags.actions[0].button, undefined);
    assert.equal(tagged.icons[0].highlighted, true);
    const removed = await run(filter, ["Reading"], [["Reading"], ["Reading"]], ["Other"]);
    assert.deepEqual(removed.icons.map(icon => icon.highlighted), [false, true]);
    assert.equal(removed.icons[0].title, "Open saved TiddlyWiki item");
    assert.equal(removed.icons[0].label, removed.icons[0].title);
    const stillHighlighted = await run(filter, ["Reading", "Other"], [["Reading"]], ["Other"]);
    assert.equal(stillHighlighted.icons[0].highlighted, true);
});

test("Scholar author publication rows receive the default-tags action", async () => {
    let action;
    let actionCreated;
    const actionReady = new Promise(resolve => { actionCreated = resolve; });
    const target = { ...element(), textContent: "2025" };
    const title = { textContent: "Publication", nextElementSibling: null, getAttribute: () => "/citation" };
    const item = {
        ...element(),
        querySelector: selector => ({
            "td.gsc_a_t > a": title,
            "td.gsc_a_c > a": { getAttribute: () => "https://scholar.google.com/citations?cites=123" },
            "td.gsc_a_y": target
        })[selector]
    };
    const tw = {
        getTiddlerByFilter: async () => ({ title: "Publication", tags: ["Colleague"] }),
        saveScholarAuthorCites: async () => {}
    };
    const context = {
        window: { location: { href: "https://scholar.google.com/citations?user=author" } },
        URL,
        document: {
            querySelector: () => null,
            querySelectorAll: selector => selector === "tr.gsc_a_tr" ? [item] : [],
            createElement: element
        },
        MutationObserver: class { observe() {} },
        dynamicLoadScript: async script => script.includes("tiddlywiki-api") ? { Tiddlywiki: () => tw } : {},
        Banner: async () => ({ colleague: async () => {}, tiddler: () => ({ title: "Colleague" }) }),
        Hidden: () => ({ has: () => false, create: () => {} }),
        Icon: () => ({
            openTwItem: () => ({ setAttribute(name, value) { this[name] = value; } }),
            addDefaultTags: (title, container, api, callback, size) => {
                const button = element();
                container.appendChild(button);
                action = { title, container, api, size, button };
                actionCreated();
                return button;
            }
        }),
        setItemStyle: () => {},
        console
    };
    vm.createContext(context);
    vm.runInContext(read("scripts/scholar.js"), context);
    const scholar = await context.Scholar({ tiddlywikihost: "http://localhost:8080", defaulttags: "Reading" });
    await scholar.execute();
    await actionReady;
    assert.equal(action.title, "Publication");
    assert.equal(item.classes.has("tw-scholar-match"), true);
    assert.equal(action.container.children[0].title, "Open saved TiddlyWiki item");
    assert.equal(action.container.children[0]["aria-label"], "Open saved TiddlyWiki item");
    assert.equal(target.children[0], action.container);
    assert.equal(action.container.classes.has("tw-secondary-control"), true);
    assert.equal(action.container.classes.has("tw-scholar-control"), true);
    assert.equal(action.container.classes.has("tw-scholar-has-default-tags"), true);
    assert.equal(action.container.children[1], action.button);
    assert.equal(action.button.classes.has("tw-secondary-action"), true);
    assert.equal(action.api, tw);
    assert.equal(action.size, "tw-svg-small");
});

test("highlight tags are restored, saved, and reset with extension options", () => {
    const ids = ["tiddlywikihost", "zoterohost", "zoteroconnectorid", "singlefileid", "highlighttags", "defaulttags", "status", "save", "reset", "save-shortcut", "configure-shortcuts"];
    const elements = Object.fromEntries(ids.map(id => [id, {
        value: "",
        textContent: "",
        addEventListener(event, callback) { this[event] = callback; }
    }]));
    let stored = { scholarhighlighttags: "Reading [[To Read]]" };
    const document = {
        getElementById: id => elements[id],
        addEventListener(event, callback) { this[event] = callback; }
    };
    let shortcut = "Ctrl+Shift+Y";
    let openedUrl;
    const chrome = { runtime: {}, commands: { getAll: callback => callback([{ name: "save-publication", shortcut }]) }, tabs: {
        create: (options, callback) => { openedUrl = options.url; callback(); }
    }, storage: { sync: {
        get: (defaults, callback) => callback({ ...defaults, ...stored }),
        set: (values, callback) => { stored = { ...stored, ...values }; callback(); }
    } } };
    const window = { addEventListener(event, callback) { this[event] = callback; } };
    vm.runInNewContext(read("scripts/options.js"), { document, chrome, window, setTimeout: () => {} });
    document.DOMContentLoaded();
    assert.equal(elements["save-shortcut"].textContent, "Ctrl+Shift+Y");
    elements["configure-shortcuts"].click();
    assert.equal(openedUrl, "chrome://extensions/shortcuts");
    shortcut = "";
    window.focus();
    assert.equal(elements["save-shortcut"].textContent, "Not set");
    assert.equal(elements.highlighttags.value, "Reading [[To Read]]");
    assert.equal(elements.defaulttags.value, "");
    elements.highlighttags.value = "Important";
    elements.defaulttags.value = "[[Tag 1]] Tag2";
    elements.zoteroconnectorid.value = " connector-id ";
    elements.save.click();
    assert.equal(stored.highlighttags, "Important");
    assert.equal(stored.defaulttags, "[[Tag 1]] Tag2");
    assert.equal(stored.zoteroconnectorid, "connector-id");
    document.DOMContentLoaded();
    assert.equal(elements.highlighttags.value, "Important");
    assert.equal(elements.defaulttags.value, "[[Tag 1]] Tag2");
    assert.equal(elements.zoteroconnectorid.value, "connector-id");
    elements.reset.click();
    assert.equal(stored.highlighttags, "");
    assert.equal(stored.defaulttags, "");
    assert.equal(stored.zoteroconnectorid, "");
    document.DOMContentLoaded();
    assert.equal(elements.highlighttags.value, "");
});

test("content options use the general setting and preserve the previous setting", async () => {
    let stored = {};
    const chrome = { storage: { sync: {
        get: (defaults, callback) => callback({ ...defaults, ...stored })
    } } };
    const context = {
        chrome,
        document: { readyState: "loading" },
        window: { location: { href: "https://example.com" }, addEventListener: () => {} },
        context_menu: () => {}
    };
    vm.createContext(context);
    vm.runInContext(read("scripts/content.js"), context);
    assert.equal((await context.loadOptions()).highlighttags, "");
    assert.equal((await context.loadOptions()).defaulttags, "");
    assert.equal((await context.loadOptions()).zoteroconnectorid, "");
    stored = { scholarhighlighttags: "Reading" };
    assert.equal((await context.loadOptions()).highlighttags, "Reading");
    stored.highlighttags = "";
    assert.equal((await context.loadOptions()).highlighttags, "");
    stored.highlighttags = "Important";
    assert.equal((await context.loadOptions()).highlighttags, "Important");
});
