const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

test("Scholar highlights icons using the titles returned by the configured filter", async () => {
    const apiSource = read("scripts/api/tiddlywiki-api.js");
    const api = await import(`data:text/javascript;base64,${Buffer.from(apiSource).toString("base64")}`);
    const parseStringArray = api.Tiddlywiki().parseStringArray;

    async function run(filter, resultTitles, itemTags) {
        const icons = [];
        const items = itemTags.map((tags, index) => {
            const icon = { classes: new Set(), title: "" };
            icon.classList = { add: name => icon.classes.add(name) };
            icons.push(icon);
            return {
                dataset: { cid: String(index) },
                querySelector: selector => selector === "div.gs_fl, h3.gs_ora_tt"
                    ? { appendChild: child => assert.equal(child, icon) } : null,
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
                return { title: "Publication", tags: itemTags[index], "scholar-cites": "456" };
            }
        };
        const context = {
            window: { location: { href: "https://scholar.google.com/scholar?q=test" } },
            URL,
            document: { querySelectorAll: () => items },
            dynamicLoadScript: async script => script.includes("tiddlywiki-api") ? { Tiddlywiki: () => tw } : {},
            Hidden: () => ({ has: () => false, create: () => {} }),
            Icon: () => ({ openTwItem: () => icons.shift() }),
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
        return { filters, icons: allIcons.map(icon => ({
            highlighted: icon.classes.has("tw-scholar-highlight"),
            title: icon.title
        })) };
    }

    const filter = "[[APSIM]taggingtree[]tag[Domain]]";
    const result = await run(filter, ["Reading", "To Read"], [
        ["Other", "To Read"], "Other [[To Read]]", "ReadingList", undefined, ["Reading"]
    ]);
    assert.deepEqual(result.filters, [filter]);
    assert.deepEqual(result.icons.map(icon => icon.highlighted), [true, true, false, false, true]);
    assert.equal(result.icons[0].title, "Highlighted TiddlyWiki tag");
    const empty = await run("  ", ["Reading"], [["Reading"]]);
    assert.deepEqual(empty.filters, []);
    assert.equal(empty.icons[0].highlighted, false);
    const noMatches = await run(filter, [], [["Reading"]]);
    assert.equal(noMatches.icons[0].highlighted, false);
});

test("highlight tags are restored, saved, and reset with extension options", () => {
    const ids = ["tiddlywikihost", "zoterohost", "singlefileid", "highlighttags", "status", "save", "reset"];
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
    const chrome = { storage: { sync: {
        get: (defaults, callback) => callback({ ...defaults, ...stored }),
        set: (values, callback) => { stored = { ...stored, ...values }; callback(); }
    } } };
    vm.runInNewContext(read("scripts/options.js"), { document, chrome, setTimeout: () => {} });
    document.DOMContentLoaded();
    assert.equal(elements.highlighttags.value, "Reading [[To Read]]");
    elements.highlighttags.value = "Important";
    elements.save.click();
    assert.equal(stored.highlighttags, "Important");
    document.DOMContentLoaded();
    assert.equal(elements.highlighttags.value, "Important");
    elements.reset.click();
    assert.equal(stored.highlighttags, "");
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
    stored = { scholarhighlighttags: "Reading" };
    assert.equal((await context.loadOptions()).highlighttags, "Reading");
    stored.highlighttags = "";
    assert.equal((await context.loadOptions()).highlighttags, "");
    stored.highlighttags = "Important";
    assert.equal((await context.loadOptions()).highlighttags, "Important");
});
