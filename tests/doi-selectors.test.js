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
