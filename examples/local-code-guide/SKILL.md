---
name: local-code-guide
description: Consult the local cg MCP server for team guidance when drafting code or specifications, or reviewing existing code.
---

Call `get_guidance` on the `cg` MCP server. For new code, request `code`. For a specification, request `spec`. For existing code, request `review` and apply the returned checks to the files in scope.

For a review, cite the relevant file and line for each finding. Distinguish checks you performed from checks that need more evidence. If the server is unavailable, report that the team guidance could not be retrieved.
