const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");

test("shortcut invokes the save button on the active tab and reports when unavailable", async () => {
    let messageListener;
    let pageListener;
    let commandListener;
    let button = { click: () => { clicks++; } };
    let clicks = 0;
    const warnings = [];
    const targets = [];
    const chrome = {
        runtime: {
            onMessage: { addListener: listener => { messageListener = listener; } },
            onInstalled: { addListener: () => {} }
        },
        tabs: { sendMessage: async (id, message) => {
            targets.push(id);
            return new Promise(resolve => pageListener(message, {}, resolve));
        } },
        commands: { onCommand: { addListener: listener => { commandListener = listener; } } },
        storage: { sync: { get: (defaults, callback) => callback(defaults) } },
        action: { onClicked: { addListener: () => {} } },
        alarms: { onAlarm: { addListener: () => {} } }
    };
    const context = {
        chrome, URL,
        document: { getElementById: id => id === "tw-banner" ? {
            shadowRoot: { getElementById: id => id === "pubconnector-save-publication" ? button : null }
        } : null },
        console: { log: () => {}, warn: (...args) => warnings.push(args), error: () => {} },
        Tiddlywiki: () => ({}),
        ScheduleTask: async () => ({ Update: () => {} }),
        WebSocket: class {}
    };
    vm.createContext(context);
    vm.runInContext(read("scripts/context_menu.js"), context);
    context.context_menu({});
    pageListener = messageListener;
    vm.runInContext(read("scripts/background.js").replace(/^import .*;\s*$/gm, ""), context);

    await commandListener("save-publication", { id: 42 });
    assert.deepEqual(targets, [42]);
    assert.equal(clicks, 1);
    await commandListener("other-command", { id: 42 });
    assert.equal(clicks, 1);
    button = null;
    await commandListener("save-publication", { id: 42 });
    assert.match(warnings[0][1], /not available/);
    await commandListener("save-publication", undefined);
    assert.match(warnings[1][0], /active tab is unavailable/);
});
