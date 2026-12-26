"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const createEditor = require("../server.js");
const Cards = require("../cards.js");

// Exercise the real handler without binding a network port or calling GitHub.
function get(server, url, method = "GET") {
    return new Promise(resolve => {
        server.emit("request", { method, url }, {
            writeHead(status, headers) { this.status = status; this.headers = headers; },
            end(body) { resolve({ body, status: this.status, headers: this.headers }); },
        });
    });
}

const sample = {
    login: "Alice", repos: 2, originals: 1, languages: [["C#", 1]], stars: 10,
    followers: 7, pulls: 6, commits: 9876, issues: 22, fetchedAt: new Date().toISOString(),
};
const endpoint = "/api/card.svg?username=Alice";

test("simultaneous SVG requests share a snapshot and a manual refresh replaces it", async () => {
    let calls = 0;
    const server = createEditor(async () => ({ ...sample, stars: ++calls }));
    const [stats, languages] = await Promise.all([get(server, endpoint), get(server, endpoint + "&type=languages")]);
    assert.equal(calls, 1);
    assert.match(stats.headers["Content-Type"], /^image\/svg\+xml/);
    assert.match(stats.body, /Stars on original repos 1,/);
    assert.match(languages.body, /C# 1/);
    assert.equal((await get(server, endpoint)).body, stats.body);
    const refresh = await get(server, "/api/profile?username=alice");
    assert.equal(JSON.parse(refresh.body).stars, 2);
    assert.match((await get(server, endpoint)).body, /Stars on original repos 2,/);
    assert.equal(calls, 2);
});

test("custom live embeds serve exactly the SVG displayed in the editor", async () => {
    const server = createEditor(async () => sample);
    const card = Cards.render(sample, "languages", Cards.themes.gruvbox, false, "https://example.com");
    const url = new URL(card.live.match(/\]\((https:.*?)\)/)[1]);
    const response = await get(server, url.pathname + url.search);
    assert.equal(response.status, 200);
    assert.equal(response.body, card.svg);
});

test("a partial search is never cached as a complete stats card", async () => {
    const server = createEditor(async () => ({ ...sample, commits: undefined, warning: "Incomplete" }));
    const failed = await get(server, endpoint);
    assert.equal(failed.status, 503);
    assert.equal(failed.headers["Cache-Control"], "no-store");
    assert.equal((await get(server, endpoint + "&type=languages")).status, 200);
});

test("the editor server only serves its allowlisted files and valid accounts", async () => {
    const server = createEditor(() => assert.fail("unexpected API call"));
    assert.match((await get(server, "/")).body, /data-server/);
    assert.equal((await get(server, "/styles.css")).status, 200);
    assert.equal((await get(server, "/server.js")).status, 404);
    assert.equal((await get(server, "/api/profile?username=a%26b")).status, 400);
    assert.equal((await get(server, endpoint, "POST")).status, 405);
});
