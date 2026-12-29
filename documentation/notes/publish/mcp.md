---
title: Connect an AI app
logo: bot
---

# Connect an AI app

Use the Model Context Protocol (MCP) to search the Relay handbook from a chat.
Twiki enables read-only MCP by default on Cloudflare sites with [[publish/authentication|GitHub sign-in and D1 migrations]].
Static sites have no MCP server.

> [!warning] Private notes
> The app can read all notes you can open, even after you close the browser.
> Check the account and callback domain before you approve access.

## Connect a reader account

Sign in to the handbook. Select **MCP server** at the bottom of the sidebar.
Choose your app. Use OAuth with dynamic client registration (DCR) and PKCE.

| App | Setup |
| --- | --- |
| ChatGPT | Select **Copy URL and open ChatGPT**. [Add the server as a plugin](https://developers.openai.com/api/docs/guides/custom-mcp-server). Install the plugin. Select it with `@` in a chat. |
| Claude | Select **Open Claude**. If the form is empty, paste the URL into a [custom connector](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp). Choose automatic registration. |
| Other apps | Copy the server URL, such as `https://relay.example.com/mcp`. Select **Streamable HTTP**. |

If prompted, sign in with GitHub. To approve the connection, select **Allow read access**.

## Try a search

> Find the Relay release checklist. What should I check in a private window? Cite the note.

The app can use `search(query)` to get up to 20 titles, IDs, and URLs.
It can use `fetch(id)` to read the [[publish/release|checklist]] as Markdown with attribution.
Twiki checks your access on each request. It excludes locked outlines and attachment contents.

## Stop access

Sign out of the session that approved the connection. Access also ends when that session expires or the owner [[publish/access|revokes access]].
The app’s data policy applies to notes it already received.

To disable MCP for everyone, set `"MCP_ENABLED": "false"` in `cloudflare.vars`.
Rebuild the site. [[publish/cloudflare|Deploy the new Worker]].
