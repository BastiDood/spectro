![Spectro Logotype](./src/lib/brand/logotype/banner-dark.svg)

Spectro lets members of a Discord server post confessions and replies without showing their names in public. Anyone with access to the moderator log can see who submitted each post. Choose a private text channel for that log.

See the [user guide](https://spectro.bastidood.dev/guide/) to set up a channel or the [command reference](https://spectro.bastidood.dev/reference/) to check permissions and options.

# Developer Guide

Use a separate Discord application and a private test server. By the end of this guide, you can submit a confession, review its log, and publish it from your local development environment.

## Install the Tools

Install Node.js 26, `pnpm` 12, Docker with Compose Watch support, [`just`](https://just.systems/), and [Nushell](https://www.nushell.sh/). On Windows, install PowerShell 7 so `just` can run `pwsh`.

Clone the repository and run `pnpm install` from its root. Run the remaining commands from the same directory. To work on unit tests alone, you can skip the Discord and Cloudflare setup and run `pnpm test:run --project unit`.

## Configure Discord and Cloudflare

1. Create a test application in the [Discord Developer Portal](https://discord.com/developers/applications). Use [Discord's setup guide](https://docs.discord.com/developers/quick-start/getting-started) to find the application ID, public key, and bot token. Wait to install the bot until you register the callbacks.
2. Create a remotely managed Cloudflare Tunnel. Choose a public hostname and point its route to `http://web:5173`. Docker Compose runs the tunnel connector for you.
3. In the repository root, create a local environment file using [Docker Compose's default naming convention](https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/). The command registration script reads the same file. Keep it out of version control.

Enter one `KEY=value` pair per line. Use the same Discord application for all three Discord values.

| Variable                 | Value                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------------ |
| `DISCORD_APPLICATION_ID` | **General Information** → **Application ID**                                                           |
| `DISCORD_PUBLIC_KEY`     | **General Information** → **Public Key**                                                               |
| `DISCORD_BOT_TOKEN`      | The token from the **Bot** page                                                                        |
| `ORIGIN`                 | Your tunnel's public HTTPS origin, such as `https://spectro-dev.example.com`, without a trailing slash |
| `TUNNEL_TOKEN`           | The token for your remotely managed Cloudflare Tunnel                                                  |

## Start the Services

Start Docker and run `just dev`. Leave that terminal open so Compose can sync your edits. In a second terminal, run `just db-migrate` to apply pending database migrations. Run it again when you pull new migrations.

Open `http://localhost:5173` and your public `ORIGIN`. Both should show the Spectro site. Only the web server needs a public route. Keep the database and development dashboards on localhost.

| Service   | Local address           | Use                                              |
| --------- | ----------------------- | ------------------------------------------------ |
| `web`     | `http://localhost:5173` | Preview the site and handle Discord interactions |
| `db`      | `localhost:5432`        | Connect to PostgreSQL                            |
| `inngest` | `http://localhost:8288` | Inspect events, steps, and retries               |
| `o2`      | `http://localhost:5080` | Search traces and logs in OpenObserve            |

Run `just db-studio` to inspect the database at `https://local.drizzle.studio`. Run `just stop` to shut down the stack.

### Sign in to Local Services

Use these Docker Compose defaults for local development only. Choose separate credentials for production.

| Service                              | Address                 | Account             | Password       |
| ------------------------------------ | ----------------------- | ------------------- | -------------- |
| [OpenObserve](http://localhost:5080) | `http://localhost:5080` | `admin@example.com` | `Password123*` |
| PostgreSQL                           | `localhost:5432`        | `postgres`          | `password`     |

To connect a database client from your host, use `postgres://postgres:password@localhost:5432/postgres`. Inside Docker Compose, use `db` as the hostname.

## Connect Discord

### Register the Callbacks

In the Developer Portal, append each path to `ORIGIN` and save the full HTTPS URL in the corresponding field. Leave the server and tunnel running while Discord verifies the endpoints.

| Field                     | Path                            | What Spectro receives                                                                                                                 |
| ------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Interactions Endpoint URL | `/webhook/discord/interaction/` | [Commands, button clicks, and form submissions](https://discord.com/developers/docs/interactions/overview#preparing-for-interactions) |
| Webhook Events URL        | `/webhook/discord/event/`       | [Application authorization events](https://discord.com/developers/docs/events/webhook-events#application-authorized)                  |

On the [Webhooks page](https://docs.discord.com/developers/events/webhook-events), enable event delivery and subscribe to **Application Authorized** (`APPLICATION_AUTHORIZED`). Save this setting before you install the app so Spectro receives the server authorization.

### Register the Commands

Register commands once for a new application and again whenever you add, change, or remove a command. Registration replaces the application's global commands. Check that `DISCORD_APPLICATION_ID` and `DISCORD_BOT_TOKEN` belong to your test application first.

Run this command from the repository root to use the base settings.

```bash
nu register.nu
```

If you keep separate development overrides, run this command instead. It loads the overrides after the base settings.

```bash
nu register.nu development
```

### Install the Bot and Test a Confession

1. On the application's **Installation** page, enable **Guild Install** with the `bot` and `applications.commands` scopes. Open the install link and add the bot to your test server.
2. Create a confession channel and a private text channel for moderator logs. Give Spectro **View Channel**, **Send Messages**, and **Attach Files** in both channels. Grant **Read Message History** in the log channel.
3. Run `/help` in the confession channel. Only you should see the command guide.
4. With **Manage Channels**, run `/setup`. Select the private log channel, choose **Require Approval**, and submit the form.
5. Run `/confess` and submit a test message. Check that it appears only in the log channel while it awaits approval.
6. With **Manage Messages** in the log channel, select **Publish**. Verify that the confession appears in the public channel without your name and that the private log records the decision.

## Troubleshooting

| Symptom                                       | What to check                                                                                                                                             |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The local site loads but the public URL fails | Run `docker compose logs tunnel`. Check the tunnel token, hostname, and route to `http://web:5173`.                                                       |
| Discord rejects a callback URL                | Verify the full path, including the trailing slash. Check that `DISCORD_PUBLIC_KEY` matches the test application, then inspect `docker compose logs web`. |
| Commands are missing                          | Confirm that you registered the commands and installed the same application on your test server.                                                          |
| A submission never reaches the log            | Check the bot's channel permissions, confirm that migrations succeeded, and inspect the run in [Inngest](http://localhost:8288).                          |
| An approval or resend fails with files        | Check that the original log message still exists and that Spectro can read its history and attach files in the destination.                               |

## Run Commands Outside Docker Compose

Compose supplies the local database connection, driver, and Inngest address. If you run tools directly on your host, use the [local connection details](#sign-in-to-local-services). Set `SPECTRO_DATABASE_DRIVER=pg` and `INNGEST_DEV=http://localhost:8288` for the local services. You can omit `ORIGIN` outside Compose if you only need the default prerendering origin.

Prefix a package command with `pnpm env:dev` to load development settings or `pnpm env:prod` to load production settings. For example, `pnpm env:dev pnpm db:migrate` applies migrations to the database in your development configuration.

### Deployment Settings

For a separate deployment, configure the following variables. Set the database driver before building and supply the remaining values at runtime.

| Variable                  | Purpose                                                                           |
| ------------------------- | --------------------------------------------------------------------------------- |
| `DISCORD_PUBLIC_KEY`      | Verify signatures on incoming Discord requests                                    |
| `DISCORD_BOT_TOKEN`       | Authenticate requests to the Discord API                                          |
| `POSTGRES_DATABASE_URL`   | Connect to PostgreSQL                                                             |
| `SPECTRO_DATABASE_DRIVER` | Select `pg` for PostgreSQL or `neon` for the Neon serverless driver at build time |
| `INNGEST_EVENT_KEY`       | Send events to Inngest                                                            |
| `INNGEST_SIGNING_KEY`     | Verify requests from Inngest                                                      |

Rebuild Spectro after changing `SPECTRO_DATABASE_DRIVER`. The build includes only the selected driver.

## Check and Build the Project

```bash
# Check formatting, lint rules, and Svelte types.
pnpm fmt
pnpm lint:eslint
pnpm lint:svelte

# Apply formatting changes.
pnpm fmt:fix

# Run all tests once, or run only the unit tests.
pnpm test:run
pnpm test:run --project unit

# Build and preview the production site.
pnpm build
pnpm preview
```

## View Local Logs and Traces

Open [OpenObserve](http://localhost:5080) and sign in with the [local credentials](#sign-in-to-local-services). Docker Compose configures the `web` service to send logs and traces to `http://o2:5080/api/default`.

If you run Spectro on your host and OpenObserve in Docker Compose, set these variables before starting Spectro.

```dotenv
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:5080/api/default
OTEL_EXPORTER_OTLP_HEADERS=Authorization=Basic%20YWRtaW5AZXhhbXBsZS5jb206UGFzc3dvcmQxMjMq
```

The header encodes the default local OpenObserve email and password. If you change either one, update the header too.

### Configure Production Telemetry

For production, set `OTEL_EXPORTER_OTLP_ENDPOINT` to your provider's base OTLP URL and `OTEL_EXPORTER_OTLP_HEADERS` to the percent-encoded headers your provider requires. Use credentials specific to your deployment.

## Legal

Spectro uses the [GNU Affero General Public License v3.0](https://www.gnu.org/licenses/agpl-3.0.html). Separate terms apply to some files, including brand assets. Check the repository's licensing notices before reusing those assets.

# Acknowledgements

Spectro is dedicated to the hundreds of students at the Department of Computer Science, University of the Philippines - Diliman who rely on anonymous confessions for their daily dose of technical discourse, academic inquiries, heated rants, quick-witted quips, and other social opportunities.

Let Spectro bind the wider computer science community closer together in pursuit of collaboration in the service of our nation.

- For the selfless student leaders keeping the spirit of the department alive.
- For the tireless mentors who frequently share their knowledge and gifts to every academic inquiry.
- For the seasoned veterans and alumni who impart their wisdom about the "real world" out there.
- For the harshest critics of the department who only strive for the quality of education that we deserve.
- For the wittiest comedians who brighten up the otherwise dry discourse.
- For the persevering pupils who exemplify utmost scholarship even in the face of setbacks.
- For the struggling students who nevertheless keep pushing out of passion for their craft.
- For the anonymous lurkers who now feel safer and empowered to participate.

Spectro is here for you. 👻

---

_Coded with ❤ by [Basti Ortiz][BastiDood]. Themes, designs, and branding by [Jelly Raborar][Anjellyrika]._

[BastiDood]: https://github.com/BastiDood
[Anjellyrika]: https://github.com/Anjellyrika
