# Changelog

## 1.0.0

First release.

- Session authentication: a workspace service account (client ID and secret)
  is exchanged for a bearer token with `client_credentials`; Zapier refreshes
  it when a call answers 401. The connection label is the workspace ID.
- Action **Run Agent**: sends a message to a hosted agent over A2A `message/send`
  and waits up to 24 seconds (default 20) for the reply. A run that is still
  going returns state `working` and its task ID instead of failing.
- Search **Find Task**: reads a task by ID with `tasks/get`.
- Trigger **Task Completed**: polls `tasks/list` for completed tasks.
- Hidden trigger **Agent List** feeds the Agent dropdown.
