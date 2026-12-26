"use strict";

// Shared by the browser editor and the snapshot command. No credentials are needed.
const GitHub = (() => {
    const api = "https://api.github.com";
    const perPage = 100;

    function username(input) {
        const value = input.trim().replace(/^@/, "");
        if (!/^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i.test(value)) {
            throw new Error("Enter a GitHub username with up to 39 letters, numbers or single hyphens.");
        }
        return value;
    }

    function sources(login) {
        const user = `${api}/users/${encodeURIComponent(login)}`;
        const search = (endpoint, qualifiers) => {
            const params = new URLSearchParams({ q: `author:${login}${qualifiers}`, per_page: 1 });
            return `${api}/search/${endpoint}?${params}`;
        };
        return {
            profile: user,
            repos: `${user}/repos?type=owner&per_page=${perPage}`,
            pulls: search("issues", " is:pr is:public"),
            issues: search("issues", " is:issue is:public"),
            commits: search("commits", " is:public"),
        };
    }

    function count(value) {
        if (!Number.isSafeInteger(value) || value < 0) {
            throw new Error("GitHub returned an invalid count. Try refreshing.");
        }
        return value;
    }

    function summarize(profile, repos) {
        const ids = new Set();
        const languages = new Map();
        let originals = 0;
        let stars = 0;
        for (const repo of repos) {
            if (!Number.isSafeInteger(repo?.id) || ids.has(repo.id) || repo.private !== false ||
                repo.owner?.id !== profile.id || typeof repo.fork !== "boolean") {
                throw new Error("GitHub returned inconsistent repository data. Try refreshing.");
            }
            ids.add(repo.id);
            if (repo.fork) continue;
            originals++;
            stars += count(repo.stargazers_count);
            const language = repo.language;
            if (language !== null && (typeof language !== "string" || !language.trim())) {
                throw new Error("GitHub returned incomplete language data. Try refreshing.");
            }
            languages.set(language, (languages.get(language) || 0) + 1);
        }
        if (ids.size !== count(profile.public_repos)) {
            throw new Error("GitHub’s repository count and list disagree. Try refreshing.");
        }
        return {
            login: profile.login,
            repos: ids.size,
            originals,
            stars: count(stars),
            followers: count(profile.followers),
            languages: [...languages].sort(([a, x], [b, y]) =>
                y - x || (a === null ? 1 : b === null ? -1 : a.localeCompare(b, "en"))),
        };
    }

    function httpError(response) {
        if (response.status === 404) return new Error("GitHub couldn’t find this public account.");
        if (response.status === 429 || (response.status === 403 && response.headers.get("X-RateLimit-Remaining") === "0")) {
            const reset = Number(response.headers.get("X-RateLimit-Reset")) * 1000;
            const retry = reset > Date.now()
                ? `Try again after ${new Date(reset).toLocaleTimeString()}.`
                : "Try again later.";
            const error = new Error(`GitHub’s request limit was reached. ${retry}`);
            error.rateLimited = true;
            return error;
        }
        return new Error(`GitHub returned HTTP ${response.status}. Try again later.`);
    }

    async function load(input, { signal, request = fetch } = {}) {
        const login = username(input);
        const urls = sources(login);
        async function get(url) {
            signal?.throwIfAborted();
            const timeout = new AbortController();
            const cancel = () => timeout.abort();
            const timer = setTimeout(cancel, 15000);
            signal?.addEventListener("abort", cancel, { once: true });
            try {
                const response = await request(url, {
                    signal: timeout.signal,
                    credentials: "omit",
                    cache: "no-store",
                    headers: { Accept: "application/vnd.github+json" },
                });
                if (!response.ok) throw httpError(response);
                return {
                    body: await response.json(),
                    hasNext: /rel="next"/.test(response.headers.get("Link") || ""),
                };
            } catch (error) {
                signal?.throwIfAborted();
                if (timeout.signal.aborted) throw new Error("GitHub took too long to respond. Try refreshing.");
                if (error instanceof TypeError) throw new TypeError("Can’t reach GitHub. Check your connection and retry.");
                if (error instanceof SyntaxError) throw new Error("GitHub returned an unreadable response. Try refreshing.");
                throw error;
            } finally {
                clearTimeout(timer);
                signal?.removeEventListener("abort", cancel);
            }
        }

        const { body: profile } = await get(urls.profile);
        if (typeof profile?.login !== "string" || profile.login.toLowerCase() !== login.toLowerCase() ||
            !Number.isSafeInteger(profile.id)) {
            throw new Error("GitHub didn’t confirm this username. Check the spelling and retry.");
        }

        // An explicit public count also lets us reject truncated or changing page sets.
        const total = count(profile.public_repos);
        const repos = [];
        for (let page = 1; ; page++) {
            const { body: batch, hasNext } = await get(`${urls.repos}&page=${page}`);
            if (!Array.isArray(batch) || batch.length !== Math.min(perPage, total - repos.length)) {
                throw new Error("GitHub returned an incomplete repository list. Try refreshing.");
            }
            repos.push(...batch);
            if (repos.length === total) {
                if (hasNext) throw new Error("GitHub’s repository list changed. Try refreshing.");
                break;
            }
        }
        const data = summarize(profile, repos);
        // Search has its own request budget. Withhold unverified rows without
        // discarding an independently verified repository and language breakdown.
        for (const metric of ["pulls", "issues", "commits"]) {
            try {
                const { body: result } = await get(urls[metric]);
                if (result?.incomplete_results !== false) {
                    throw new Error("GitHub’s search was incomplete.");
                }
                data[metric] = count(result.total_count);
            } catch (error) {
                signal?.throwIfAborted();
                data.warning = error.message;
                data.searchUnavailable = error instanceof TypeError;
                if (error.rateLimited) break;
            }
        }
        return { ...data, fetchedAt: new Date().toISOString() };
    }

    return { username, sources, load };
})();

if (typeof module !== "undefined") module.exports = GitHub;
