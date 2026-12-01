# SchemaBounce for Zapier

A [Zapier Platform CLI](https://docs.zapier.com/platform/home) integration that runs a hosted [SchemaBounce](https://schemabounce.com) agent from a Zap. Send an agent a message, get its reply, and follow up on long runs by task ID.

| Type | Name | What it does |
| --- | --- | --- |
| Action | Run Agent | Sends a message to an agent and returns its reply, or the task ID if the agent is still working. |
| Search | Find Task | Finds a task by task ID and returns its current state and reply. |
| Trigger | Task Completed | Fires when an agent task started through this connection finishes. |

The integration uses SchemaBounce's A2A endpoint. Field names and error codes follow core-api `docs/A2A_PROTOCOL_SPECIFICATION.md`.

## Connect an account

Create a workspace service account in SchemaBounce and limit it to the agents Zapier may call:

1. Open **Workspace Settings > Service Accounts** and create an account.
2. Limit it to the one agent (or the few agents) this Zap needs. Zapier can then call nothing else.
3. Copy the client ID (`sa_...`) and the client secret (`sb_sa_...`). The secret is shown once.
4. In Zapier, connect SchemaBounce and fill in:

| Field | Value |
| --- | --- |
| API URL | `https://api.schemabounce.com` (default). HTTPS is required. `http://localhost` is accepted for a local stack. |
| Workspace ID | `ws_...` |
| Client ID | The service account client ID |
| Client secret | The service account secret (stored as a password field) |

Zapier exchanges the credentials for a bearer token and refreshes it when it expires. The client secret and the token are never logged or returned in a step's output.

A service account limited to specific agents cannot list the workspace's agents, so the Agent dropdown can come up empty. Use the **Custom** tab on the field and map the agent ID by hand.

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

Once public, Zapier also exposes these actions through Zapier MCP. Names, descriptions and field help are written to read well to an AI caller: Run Agent takes an agent and a message and returns a reply or a task ID, and Find Task takes that task ID.

## License

MIT. See [LICENSE](LICENSE).
