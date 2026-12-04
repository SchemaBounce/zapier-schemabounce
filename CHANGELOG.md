# Changelog

## 1.0.0

First release on Zapier. Data movement leads (dec-370); agent runs are listed after the pipeline items.

### Data movement

- Trigger **New Database Change**: an instant REST hook. Turning the Zap on
  creates a webhook destination in the route's environment and binds it to the
  route; turning it off removes both. Optional filter on insert, update, delete.
- Action **Send Records**: sends a record, or an object or array of objects
  (batches of up to 1000), into a pipeline route whose source is an inbound
  webhook. Uses the service account token as a bearer, so the connection
  stays one set of fields. The service account needs the `pipeline:write` scope
  and a role that allows pipeline management; a 403 names what is missing.
- Action **Pause or Resume Pipeline Route**.
- Hidden triggers feed the Environment and Route dropdowns.
- The listing copy and the app's trigger and action order lead with data
  movement.
- Note on the version: Zapier requires an integration's first version to be
  1.0.x, so the pipeline items ship in 1.0.0 together with the agent items
  below rather than as 1.1.0.

### Agents and connection

- Session authentication: a workspace service account (client ID and secret)
  is exchanged for a bearer token with `client_credentials`; Zapier refreshes
  it when a call answers 401. The connection label is the workspace ID.
- Action **Run Agent**: sends a message to a hosted agent over A2A `message/send`
  and waits up to 24 seconds (default 20) for the reply. A run that is still
  going returns state `working` and its task ID instead of failing.
- Search **Find Task**: reads a task by ID with `tasks/get`.
- Trigger **Task Completed**: polls `tasks/list` for completed tasks.
- Hidden trigger **Agent List** feeds the Agent dropdown.
