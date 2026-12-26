# GitHub stats card editor

Run `node server.js` from this directory with Node.js 18 or newer. Open
[Card Studio](http://127.0.0.1:4173/). No package installation or GitHub token is required.
Opening `editor.html` directly also works, though some browsers block GitHub commit search.

Enter a GitHub username and press Enter. **View data** shows the counts, their sources and
the UTC retrieval time. Changing the theme or switching cards reuses that data.

## Add a card to a README

- **Image link** — Download the SVG, put it beside `README.md` with its original filename
  and paste the generated Markdown. To refresh, replace the SVG with a new download.
- **Text only** — Paste the dated counts directly. Copy them again after a refresh to update them.
- **Live image** — Available when the Node server is served at the root of a public HTTPS site.
  Keep the server running for GitHub to load the image. The server shares a snapshot for up
  to five minutes between image requests. GitHub may also cache the image.

## What counts

The editor compares the [public profile](https://docs.github.com/en/rest/users/users#get-a-user)
with all pages of [owned public repositories](https://docs.github.com/en/rest/repos/repos#list-repositories-for-a-user).
The repository total includes forks. Stars and languages use non-forks only, including archived
repositories. Each repository contributes one primary language or one unclassified entry.
The chart measures repository counts.

[GitHub Search](https://docs.github.com/en/rest/search/search) supplies public issues and pull
requests opened by the account and [commits attributed to the author on default branches](https://docs.github.com/en/search-github/searching-on-github/searching-commits).
These are indexed totals. They may differ from a contribution calendar that includes private activity.
Unavailable counts are omitted. A saved snapshot is labeled with its date.

## Refresh this profile

Run `node refresh-snapshot.js` to update `DavidKozdra-stats.svg`, `DavidKozdra-languages.svg`
and `snapshot.js` together. The README uses these local images so it can display the last
complete snapshot even when a card service is offline. A failed or incomplete GitHub lookup
leaves the previous files in place. Run `node --test` to check the images and their README links.
Restart the local server to load the updated offline example.
