---
name: npm-scripts
description: Look up the npm commands a project actually defines for building, testing, and starting the app.
---

Use the `list_scripts` tool from the `project_scripts` MCP server to answer questions about this project's npm commands. Quote the matching script name and its command from the result. If a requested script is absent, say so.

When recommending a script, mention any matching pre- or post-script that npm also runs. For a lookup, leave execution to the user. If the MCP tool is unavailable, tell the user to check the project's `project_scripts` MCP configuration.
