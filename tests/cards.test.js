"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const GitHub = require("../github.js");
const Cards = require("../cards.js");

test("the README embeds both local cards from the complete editor snapshot", () => {
    const profile = require("../snapshot.js");
    const read = name => readFileSync(join(__dirname, "..", name), "utf8");
    const section = read("README.md").split("## 📊 GitHub Stats")[1].split("---")[0];
    const images = [...section.matchAll(/!\[[^\]]+\]\(([^)]+)\)/g)].map(match => match[1]);
    const cards = [
        Cards.render(profile, "stats", Cards.themes.dark, true),
        Cards.render(profile, "languages", Cards.themes.radical, true),
    ];
    assert.equal(profile.warning, undefined);
    assert.deepEqual(images, cards.map(card => "./" + card.filename));
    for (const card of cards) {
        const svg = read(card.filename).trimEnd();
        assert.equal(svg, card.svg);
        assert.doesNotMatch(svg, /<script\b|<image\b|\bhref=|url\(/i);
    }
});

const repo = (id, options = {}) => ({
    id, owner: { id: 12 }, fork: false, private: false, language: "JavaScript", stargazers_count: 1, ...options,
});

// A stub for the documented profile, paginated repository and search responses.
// Test counts deliberately differ from the editor's saved example.
function fixture({ repos = [repo(1)], profile = {}, intercept } = {}) {
    const calls = [];
    async function request(input, options) {
        const url = new URL(input);
        calls.push(url);
        assert.equal(options.credentials, "omit");
        assert.equal(url.origin, "https://api.github.com");
        const custom = intercept?.(url);
        if (custom) return custom;
        if (url.pathname === "/users/Sample") {
            return Response.json({ login: "Sample", id: 12, public_repos: repos.length, followers: 7, ...profile });
        }
        if (url.pathname === "/users/Sample/repos") {
            assert.equal(url.searchParams.get("type"), "owner");
            assert.equal(url.searchParams.get("per_page"), "100");
            const offset = (Number(url.searchParams.get("page")) - 1) * 100;
            const headers = offset + 100 < repos.length ? { Link: '<https://api.github.com/>; rel="next"' } : {};
            return Response.json(repos.slice(offset, offset + 100), { headers });
        }
        const query = url.searchParams.get("q");
        const totals = {
            "author:Sample is:pr is:public": 42,
            "author:Sample is:issue is:public": 0,
            "author:Sample is:public": 12345,
        };
        assert.ok(query in totals);
        assert.equal(url.pathname, query === "author:Sample is:public" ? "/search/commits" : "/search/issues");
        return Response.json({ total_count: totals[query], incomplete_results: false, items: [] });
    }
    return { calls, load: signal => GitHub.load(" @Sample ", { request, signal }) };
}

test("accept GitHub handles and reject malformed inputs before any request", async () => {
    assert.equal(GitHub.username(" @A-2 "), "A-2");
    assert.equal(GitHub.username("a".repeat(39)).length, 39);
    for (const value of ["", "@", "-a", "a-", "a--b", "a b", "a".repeat(40), "x?theme=dark", "x/y", "a](url)"]) {
        await assert.rejects(GitHub.load(value, { request: () => assert.fail("unexpected request") }), /username/);
    }
});

test("count all public pages, excluding fork stars and counting unclassified originals", async () => {
    const repos = Array.from({ length: 200 }, (_, i) => repo(i + 1));
    repos.push(repo(201, { language: null, stargazers_count: 4 }));
    repos.push(repo(202, { fork: true, language: "Ruby", stargazers_count: 999 }));
    const api = fixture({ repos });
    const data = await api.load();
    assert.deepEqual(api.calls.filter(url => url.pathname.endsWith("/repos")).map(url => url.searchParams.get("page")), ["1", "2", "3"]);
    assert.deepEqual(data, {
        login: "Sample", repos: 202, originals: 201, stars: 204, followers: 7,
        languages: [["JavaScript", 200], [null, 1]], pulls: 42, issues: 0, commits: 12345,
        fetchedAt: data.fetchedAt,
    });
    assert.ok(Number.isFinite(Date.parse(data.fetchedAt)));
    const stats = Cards.render(data, "stats", Cards.themes.dark, true);
    assert.match(stats.text, /Default branch commits 12,345/);
    assert.match(stats.text, /Issues opened 0/);
    assert.match(stats.svg, />1 fork</);
    assert.match(stats.markdown, /\(\.\/Sample-stats\.svg\)/);
});

test("inconsistent profiles, wrong owners, incomplete pages and missing fields fail closed", async () => {
    for (const options of [
        { profile: { login: "SomeoneElse" } }, { profile: { public_repos: 2 } },
        { repos: [repo(1), repo(1)] }, { repos: [repo(1, { owner: { id: 5 } })] },
        { repos: [repo(1, { private: true })] }, { repos: [repo(1, { language: undefined })] },
        { repos: [repo(1, { stargazers_count: -2 })] }, { profile: { followers: null } },
        { intercept: url => url.pathname.endsWith("/repos") && Response.json([repo(1)], { headers: { Link: '<next>; rel="next"' } }) },
    ]) {
        await assert.rejects(fixture(options).load(), /GitHub/);
    }
});

test("rate limits and timeouts in search do not turn into zero counts or hide verified repositories", async () => {
    const api = fixture({ intercept: url => url.pathname.startsWith("/search/") && new Response("", { status: 429 }) });
    const limited = await api.load();
    assert.match(limited.warning, /limit/);
    assert.equal(api.calls.length, 3);
    assert.equal(limited.repos, 1);
    assert.equal(limited.pulls, undefined);
    const timedOut = await fixture({ intercept: url => url.pathname === "/search/commits" &&
        Response.json({ total_count: 9, incomplete_results: true }) }).load();
    assert.match(timedOut.warning, /incomplete/);
    const stats = Cards.render(timedOut, "stats", Cards.themes.light, true);
    assert.doesNotMatch(stats.svg + stats.text, /commits|undefined|NaN/);
    assert.match(stats.text, /Pull requests opened 42/);
});

test("aborts stop a load without producing a stale or partial card", async () => {
    const controller = new AbortController();
    const api = fixture({ intercept(url) {
        if (url.pathname.endsWith("/repos")) controller.abort();
    } });
    await assert.rejects(api.load(controller.signal), { name: "AbortError" });
    assert.equal(api.calls.length, 2);
});

test("empty accounts and accounts with only forks have no language segments", async () => {
    for (const repos of [[], [repo(1, { fork: true })]]) {
        const data = await fixture({ repos }).load();
        assert.equal(data.originals, 0);
        assert.equal(data.stars, 0);
        const card = Cards.render(data, "languages", Cards.themes.radical, true);
        assert.match(card.svg, /No original repositories/);
        assert.doesNotMatch(card.svg, /NaN|Infinity|undefined|stroke-dasharray/);
        assert.doesNotMatch(card.text, /undefined| · $/);
    }
});

test("a long list of languages uses the complete denominator and escapes SVG metacharacters", async () => {
    const repos = ["A&B", "A&B", "C#", "D", "E", "F", "G", "H", "I", "J"].map((language, i) => repo(i + 1, { language }));
    const data = await fixture({ repos }).load();
    const card = Cards.render(data, "languages", Cards.themes.midnight, true);
    assert.match(card.svg, /A&amp;B/);
    assert.match(card.text, /Other 4/);
    const arcs = [...card.svg.matchAll(/stroke-dasharray="([\d.]+) ([\d.]+)"/g)];
    assert.equal(arcs.length, 6);
    assert.ok(Math.abs(arcs.reduce((total, [, length, circle]) => total + length / circle, 0) - 1) < 1e-9);
});

test("live links round-trip every preset, custom colors, card type and icon setting", async () => {
    const data = await fixture().load();
    const themes = [...Object.values(Cards.themes), { ...Cards.themes.light, bg: "#aaccff", title: "#bbaadd" }];
    for (const style of themes) {
        for (const type of ["stats", "languages"]) {
            for (const icons of [true, false]) {
                const card = Cards.render(data, type, style, icons, "https://example.com");
                const url = new URL(card.live.match(/\]\((https:.*?)\)/)[1]);
                assert.equal(url.searchParams.get("username"), data.login);
                const parsed = Cards.readOptions(url.searchParams);
                assert.equal(Cards.render(data, parsed.kind, parsed.style, parsed.icons).svg, card.svg);
            }
        }
    }
    const colors = Cards.readOptions(new URLSearchParams({ title_color: '" onload="bad', bg_color: "abc" }));
    assert.deepEqual(colors.style, Cards.themes.midnight);
});
