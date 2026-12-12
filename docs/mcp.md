# MCP server over stdio

`movers mcp` gives the tools of the agent to an MCP client over stdio. It uses the same code as the command line. Each result has structured content (typed, with an output schema, holding every figure with its source) and a text. The text of `explain_token`, `get_move_note`, `who_knew`, `repeat_early_buyers` and `early_buyers_active` is the layout of the terminal: the finding first, a short table where there is one, numbered sources, the CoinGecko line. `markdown: true` on the tools that take it gives the Markdown with a link on every figure instead.

[docs/agents.md](agents.md) has the table of tools, what each one costs and the fields of its result.

A failure returns one line and an error flag. It never returns a stack or a key.

Stdout carries the protocol only. Do not start the server with `npm run`, because npm prints a header on stdout. Start Node on the file, with the absolute path of the repository, after `npm ci`. The server does not read `.env`: give it the variables through the client (`-e KEY=value` or `env`), as the examples do.

```sh
claude mcp add angler-movers -e DEMO_MODE=true -- node /path/to/angler-movers/packages/cli/src/main.ts mcp
```

For Claude Desktop, add this to `claude_desktop_config.json` (Settings, Developer, Edit Config) and restart the app:

```json
{
  "mcpServers": {
    "angler-movers": {
      "command": "node",
      "args": ["/path/to/angler-movers/packages/cli/src/main.ts", "mcp"],
      "env": { "DEMO_MODE": "true" }
    }
  }
}
```

`DEMO_MODE=true` uses the recorded data. For live data, set `DEMO_MODE` to `false` and add the live variables to `env`. Then ask the client: "Who knew before the news about ETCHY?" (a symbol from the manifest), or "List the moves you detect."
