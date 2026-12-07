# The same agent in Make and Zapier

| n8n | Make | Zapier |
|---|---|---|
| AI Agent node with Claude | Make AI Agents, with Anthropic Claude as the model | Zapier Agents (pick Claude where the account allows), or a Zap with the Anthropic app for a fixed flow |
| Tools as n8n workflows ("Call n8n Workflow Tool") | Scenarios added to the agent as tools | Zaps or actions added as agent tools; Zapier MCP exposes actions as tools to Claude |
| Read tools on Data Tables | Data stores, or your field-service app's search modules | Zapier Tables, or your field-service app's search actions |
| The rules in `src/policy.js` | Code in a scenario: Make has no general code step on most plans, so a small function behind a webhook | Code by Zapier (plain JavaScript, no dependencies) |
| Send-and-wait approval email | No built-in pause: the scenario emails links that hit a webhook, which starts a second scenario to apply the decision | The human-in-the-loop step (Zapier's approval request) pauses the Zap until someone approves |
| Approved action (order, move, credit, text) | HTTP or the app's module in the second scenario | The action after the approval step |
| Ledger Data Table | Data store: add a record from each tool scenario | Zapier Tables: create record |
| Daily summary | Scheduled scenario | Schedule by Zapier |
| MCP Server Trigger (read tools only) | Make's MCP server exposes scenarios as tools | Zapier MCP exposes selected actions as tools |
| n8n Evaluations (25 cases) | No equivalent; run the cases from a sheet with a scheduled scenario and score them in code | No equivalent |

What doesn't carry over directly: identity from the channel (Make and Zapier agents see the message, so the caller has to be passed into every tool explicitly), and the approval as the only path to a side effect, which in both tools depends on how the scenarios or Zaps are split rather than on the platform.
