# Eastern College of Engineering Library

This private library workspace opens at sign-in or the authenticated workspace. Accounts are provisioned from the server console.

## Local setup

Use a supported Node.js LTS release with SQLite 3.51.3 or newer. The app uses Node's built-in SQLite driver. Install dependencies with npm.

```sh
npm ci
openssl rand -base64 48
```

Create `.env.local` with the settings below. Replace the example secret with the generated value and keep it stable between restarts.

```dotenv
BETTER_AUTH_URL=http://localhost:3000
BETTER_AUTH_SECRET=replace-with-the-generated-secret
# Optional. The default is .data/library.sqlite.
# SQLITE_PATH=/absolute/path/to/library.sqlite
```

```sh
npm run db:migrate
npm run accounts -- create admin@example.edu application_admin "Library Administrator"
npm run dev -- --hostname 127.0.0.1
```

The account command prompts for a password. Open [localhost:3000](http://localhost:3000), sign in, and complete authenticator setup for either administrator role. Store the recovery codes securely. For local HTTP, open the exact origin configured in `BETTER_AUTH_URL`.

Valid roles are `application_admin`, `library_admin`, `teacher`, and `student`. Use `npm run accounts -- set-role <email> <role>` to change a role and `npm run accounts -- disable <email>` to deactivate an account. Both commands revoke existing sessions.

## Deployment

Keep the SQLite database on persistent local storage outside the web root. Run the migration with the runtime configuration before starting the service. Deploy behind an HTTPS reverse proxy with the Next.js origin bound to a private interface. Set `BETTER_AUTH_URL` to the exact HTTPS origin. The proxy must overwrite `X-Real-IP` with the trusted client address for authentication rate limiting. Keep the proxy and origin pointed at the same host name for sign-in.

Run `npm run lint` and `npm run build` before deployment. See [AGENTS.md](AGENTS.md) for the project context.
