# SchemaBounce for Zapier

A [Zapier Platform CLI](https://docs.zapier.com/platform/home) integration for [SchemaBounce](https://schemabounce.com), a data movement platform. Start a Zap the moment a pipeline captures a database change, send records into a SchemaBounce pipeline, and pause or resume a pipeline route. It also runs a hosted SchemaBounce agent from a Zap.

| Type | Name | What it does |
| --- | --- | --- |
| Trigger | New Database Change | Fires instantly when a row is inserted, updated or deleted in a source that a pipeline route captures. No polling. |
| Action | Send Records | Sends one or more JSON records into a pipeline route whose source is an inbound webhook. |
| Action | Pause or Resume Pipeline Route | Stops a route from moving data, or starts a paused one. |
| Action | Run Agent | Sends a message to an agent and returns its reply, or the task ID if the agent is still working. |
| Search | Find Task | Finds an agent task by task ID and returns its current state and reply. |
| Trigger | Task Completed | Fires when an agent task started through this connection finishes. |

The agent items use SchemaBounce's A2A endpoint. Field names and error codes follow core-api `docs/A2A_PROTOCOL_SPECIFICATION.md`.

## Connect an account

Create a workspace service account in SchemaBounce and give it only the scopes the items you use need:

| You use | Scopes the service account needs |
| --- | --- |
| New Database Change | `environments:read`, `pipeline:read`, `pipeline:write`, `sinks:read`, `sinks:write` |
| Send Records | none from the service account (see the ingest key below) |
| Pause or Resume Pipeline Route | `environments:read`, `pipeline:read`, `pipeline:write` |
| Run Agent, Find Task, Task Completed | access to the agent. Limit the account to the one agent (or few agents) the Zap needs. |

1. Open **Workspace Settings > Service Accounts** and create an account with those scopes.
2. Copy the client ID (`sa_...`) and the client secret (`sb_sa_...`). The secret is shown once.
3. In Zapier, connect SchemaBounce and fill in:

| Field | Value |
| --- | --- |
| API URL | `https://api.schemabounce.com` (default). HTTPS is required. `http://localhost` is accepted for a local stack. |
| Workspace ID | `ws_...` |
| Client ID | The service account client ID |
| Client secret | The service account secret (stored as a password field) |
| Ingest key | Optional. Only for Send Records. See below. |

Zapier exchanges the credentials for a bearer token and refreshes it when it expires. The client secret and the token are never logged or returned in a step's output.

A service account limited to specific agents cannot list the workspace's agents, so the Agent dropdown can come up empty. Use the **Custom** tab on the field and map the agent ID by hand.

### Ingest key (Send Records only)

SchemaBounce's ingest endpoint does not accept the service account token. It accepts a pipeline ingest key in the `X-API-Key` header. Create one in the SchemaBounce console (pipeline keys), or with a service account that has `pipeline:write`:

```
POST /api/v1/workspaces/{workspaceId}/pipeline/keys
{ "name": "zapier", "environment_id": "env_..." }
```

The secret in the response is shown once. Paste it into **Ingest key** on the connection. It is sent only to the ingest endpoint and never logged.

## New Database Change

An instant trigger (a REST hook). Pick the **Environment** and the **Route**, and optionally which **Changes** to listen for.

How it works. Turning the Zap on creates a webhook destination in the route's environment, pointed at the Zap's hook URL, and binds it to the route. Turning the Zap off removes both. Each change arrives as one event:

```json
{
  "id": "98213238-ca4c-489d-99fc-ad80f3ed1e21",
  "source_type": "webhook",
  "source_name": "webhook_batch",
  "event_type": "insert",
  "operation": "INSERT",
  "payload": { "order_id": 3, "total": 7 },
  "produced_at": "2026-12-03T18:38:05.471514723Z",
  "timestamp": "2026-12-03T18:38:05.480540136Z",
  "route_id": "79a6fab9-bfa0-4951-8322-e10d7abda0c7",
  "workspace_id": "ws_abc123",
  "environment_id": "env_abc123"
}
```

For a database source the event also carries the table and schema, and `payload` is the changed row. The sample came from a webhook-source route, which uses the same delivery path. SchemaBounce keeps no log of past deliveries to read back, so the Zap editor's test step shows this sample until a real change arrives.

Things to know:

- **The destination must reach Zapier over the public internet.** Zapier's hook URLs are public, so this holds for every Zap.
- **Each turn on or off takes about 40 seconds to apply.** Adding or removing the destination re-renders the environment's worker. The first delivery arrives after that.
- **The hook URL is the only secret.** Deliveries to Zapier are not signed. Zapier's hook URLs are long random strings, but anyone who learns one can post to it, so do not share it. The n8n node verifies a signature on every delivery.
- **Pausing the route** in SchemaBounce stops deliveries without removing the destination.

## Send Records

Sends records to a route whose source is an inbound webhook. Fill in **Record fields** for one record, or **Records (JSON)** for an object or an array of objects (up to 1000 per request; longer lists are split). Needs the **Ingest key** on the connection. Output: `Route ID`, `Records accepted`, `First event ID`.

## Pause or Resume Pipeline Route

Pick the **Environment**, the **Route** and the **Action**. Output: `Route ID`, `Environment ID`, `Status` (`paused` or `active`).

## Run Agent and the 30 second limit

Zapier stops an action at about 30 seconds, and many agent runs take longer. Run Agent waits for the reply up to **Wait for reply (seconds)** (default 20, at most 24) and then returns, so the step never times out:

- **Finished in time:** `State` is `completed` and `Reply` holds the agent's answer.
- **Still working:** the step succeeds with `State` set to `working` and the `Task ID`. The agent keeps running. Add a **Find Task** step (after a Delay) or start a second Zap on **Task Completed** to get the reply.
- **Failed, canceled or rejected:** the step errors with the agent's message and the task ID, so the Zap shows the failure and Zapier's error handling applies.
- **Needs a person:** `State` is `input_required` or `auth_required`. The agent is waiting on an approval or an answer in SchemaBounce, so the step does not wait for it.

Why this design: one long-lived waiting step cannot be made to work inside Zapier's limit, and a failing step on every slow run would make the common case look broken. Returning the task ID keeps the Zap valid and makes the follow-up explicit.

### Output

`Task ID`, `Conversation ID`, `State` (`completed`, `working`, `input_required`, ...), `Raw task state` (the A2A value), `Reply`, `Error message`, `Input tokens`, `Output tokens`, `Cost (USD)` (the reconciled figure when SchemaBounce has one, otherwise the estimate), `Model`, `Provider`, `Created at`, `Updated at`. Usage fields appear when the platform reports them.

### Conversations

Map the `Conversation ID` from one Run Agent step into the next step's **Conversation ID** field to continue a conversation with the same agent memory. A conversation handles one message at a time: a send while the previous one is running errors with "still working on the previous message". A conversation belongs to the service account and agent that started it.

Each message is tagged with an external reference (`source: zapier`, `externalId: <zap id>`), so the run shows where it came from in SchemaBounce.

Run Agent needs a SchemaBounce API release that accepts the `zapier` source. It ships with the next production promotion; until then a send to production is rejected with a 400.

## Task Completed

Polls `tasks/list` for the chosen agent with `state = TASK_STATE_COMPLETED`, newest first, 100 per poll. SchemaBounce lists only tasks sent by the connected service account, so the trigger fires for runs started through this connection (for example by Run Agent in another Zap), not for scheduled or chat runs. Failed tasks do not trigger it.

## Development

Requires Node 22 or later.

```sh
npm install
npm test
npx zapier-platform validate
```

`npm test` uses `node --test` with `zapier-platform-core`'s test tools and nock. No test makes a real network call.

### Branches

All work lands on `development`. `main` is the release branch: it only changes through a pull request from `development`, and every `zapier push` runs from `main`.

### Push and publish

Pushing and publishing need a Zapier developer account and are done by the integration owner, from a checkout of `main`:

```sh
npx zapier-platform login
npx zapier-platform register "SchemaBounce"   # first time only
npx zapier-platform push
```

Then, in the Zapier Platform UI, add the integration's icon and listing details and submit it for public review. Zapier requires every trigger, action and search to have a turned-on test Zap with a successful run before it will review the submission, plus a non-expiring SchemaBounce test account for `integration-testing@zapier.com` with a service account scoped to a demo agent.

## Zapier MCP

Once public, Zapier also exposes these actions through Zapier MCP. Names, descriptions and field help are written to read well to an AI caller: Send Records takes a route and records, Pause or Resume Pipeline Route takes a route and an action, Run Agent takes an agent and a message and returns a reply or a task ID, and Find Task takes that task ID.

## License

MIT. See [LICENSE](LICENSE).
