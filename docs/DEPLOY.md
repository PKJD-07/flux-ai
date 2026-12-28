# Putting Flux AI online

The website goes on **Vercel**, the server on **Render** and the database on **Neon**, each on its
free plan. Do the steps in order. Vercel's free plan is for non-commercial use.

Write down these as you get them. **Never put them in a file inside the project.**

| Value | From step |
|---|---|
| Live database connection string | 2 |
| Render address, such as `https://flux-ai-api-ab12.onrender.com` | 4 |
| Website address, such as `https://flux-ai.vercel.app` | 6 |

## 1. Put your code on GitHub

1. Commit your work and push your branch.
2. On GitHub, open a pull request into `main`. The **Checks** workflow runs three jobs.
3. When all three are green, merge it. Render and Vercel deploy from `main`.

## 2. Make a new Neon project for the live app

Never use `flux_dev`: that is your practice data.

1. In the [Neon console](https://console.neon.tech), click **New project**.
2. Name it `flux-live`. Region: **AWS Asia Pacific (Singapore)**. PostgreSQL version: **18**.
3. Click **Connect**, switch **Connection pooling** on, and copy the connection string. It contains
   `-pooler` and ends with `sslmode=require...`. This is your live database connection string.

You don't create any tables. The first deploy does that.

## 3. Get an AI key (optional)

Create a key at [console.groq.com](https://console.groq.com). Without one the app still works and
writes its answers itself.

## 4. Render (the server)

1. Sign up at [render.com](https://render.com) with GitHub.
2. Click **New** → **Blueprint**, and choose this repository. Render reads `render.yaml`.
3. It asks for the values below. Then click **Apply**.

| Name | Type this |
|---|---|
| `DATABASE_URL` | The live connection string from step 2 |
| `GOOGLE_CLIENT_ID` | Your client ID (ends in `.apps.googleusercontent.com`) |
| `FRONTEND_ORIGINS` | `https://example.com` for now. You fix it in step 7 |
| `AI_API_KEY` | Your Groq key, or leave it empty |
| `SENTRY_DSN` | Leave empty. Step 9 |

4. Wait for the deploy to say **Live**. The build installs the packages and runs the migrations.
5. Copy the service's address from the top of its page, then open `that-address/health` in your
   browser. You should see `{"status":"ok"}`.

## 5. Tell Vercel where the server is

1. Open `frontend/vercel.json`.
2. Replace `https://your-render-service.invalid` with your Render address. Keep `/api/:path*` after it.
3. Commit this on a branch, open a pull request, and merge it when the checks are green.

## 6. Vercel (the website)

1. Sign up at [vercel.com](https://vercel.com) with GitHub.
2. Click **Add New** → **Project**, and import this repository.
3. Set **Root Directory** to `frontend`. The framework is found automatically (Vite).
4. Add environment variables:

| Name | Value |
|---|---|
| `VITE_GOOGLE_CLIENT_ID` | The same client ID |

5. Click **Deploy**, and copy the website address.
6. In **Settings** → **Environment Variables**, add `VITE_SITE_URL` with that address (no `/` at the
   end). Then in **Deployments**, open the ⋮ menu of the latest one and click **Redeploy**.

## 7. Let the server accept the website

In Render: your service → **Environment** → set `FRONTEND_ORIGINS` to the website address exactly,
with `https://` and no `/` at the end. Save, and wait for it to redeploy.

## 8. Google sign-in for the live address

1. Open [Google Cloud Console](https://console.cloud.google.com) → **APIs & Services** →
   **Credentials**, and click your OAuth client.
2. Under **Authorized JavaScript origins**, add your website address. Keep the `localhost` one.
   No redirect URI is needed. Save.
3. Open the **OAuth consent screen** (Google Auth Platform → Audience). If the status is
   **Testing**, only the test users you listed can sign in. Click **Publish app** to let anyone.
4. Under **Branding**, set the privacy link to `your-website/privacy` and the terms link to
   `your-website/terms`.

A change here can take a few minutes to work.

## 9. Error reports with Sentry (optional)

1. Sign up at [sentry.io](https://sentry.io) and pick the free **Developer** plan.
2. Create two projects: one for **FastAPI** and one for **Browser JavaScript**. Each shows a DSN.
3. In each project: **Settings** → **Security & Privacy** → turn on **Prevent Storing of IP
   Addresses**.
4. Put the FastAPI DSN in Render as `SENTRY_DSN`.
5. Put the JavaScript DSN in Vercel as `VITE_SENTRY_DSN`, then redeploy (as in step 6.6).

Reports hold the kind of error and where in the code it happened. Error messages, amounts,
descriptions, questions and emails are removed before anything is sent.

## 10. Check the live site

Open the website address and tick these off:

- [ ] `your-website/api/v1/health` shows `{"status":"ok"}` (Vercel reaches Render)
- [ ] You can sign in with Google
- [ ] Add a transaction, reload the page: you are still signed in and it is still there
- [ ] Ask Flux a question and get an answer
- [ ] Sign out, then open `your-website/overview`: you are asked to sign in
- [ ] `your-website/api/v1/test/sign-in` shows "Not Found"
- [ ] Leave it for 20 minutes, then reload: "Waking up the server" appears, then your data

Preview deployments that Vercel makes for pull requests can show the pages but cannot sign in,
because the server accepts only the main address.

## 11. Weekly backups

The **Weekly backup** workflow runs from a separate **private** repository, `flux-ai-backups`. It
copies the live database every Sunday at 2 am India time, encrypts it, and keeps it on GitHub for
30 days.

**Backups must never run from this public repository.** Anyone signed in to GitHub could download
the backup files, and GitHub pauses scheduled workflows in a public repository after 60 quiet days.
Don't add the backup workflow or its secrets here, and keep `flux-ai-backups` private.

Switch this on **before other people start using the app**: the privacy page says backups exist.

### Switch it on

1. Make a passphrase and save it somewhere safe, such as a password manager. Without it the
   backups cannot be opened.

```bat
python -c "import secrets; print(secrets.token_urlsafe(32))"
```

2. On GitHub, in `flux-ai-backups`: **Settings** → **Secrets and variables** → **Actions** →
   **New repository secret**. Add `BACKUP_DATABASE_URL` (the live connection string) and
   `BACKUP_PASSPHRASE`.
3. Still in `flux-ai-backups`: **Actions** → **Weekly backup** → **Run workflow**. When it is green,
   open the run and check that there is a `database-backup` file at the bottom.

GitHub emails you if a run fails.

### Restore a backup

Practise this once, into a spare branch, so you know it works.

1. Install the PostgreSQL 18 **Command Line Tools** from
   [postgresql.org](https://www.postgresql.org/download/windows/). You don't need the server.
2. Download `database-backup` from a workflow run in `flux-ai-backups` and unzip it into this
   project's `backups` folder.
3. In Neon, create a branch (**Branches** → **New branch**), add an **empty database** to it, and
   copy that database's connection string.
4. In Command Prompt, in the project folder (use your own file name):

```bat
set "PATH=C:\Program Files\PostgreSQL\18\bin;%PATH%"
set "RESTORE_DATABASE_URL=paste the connection string here"
set "BACKUP_PASSPHRASE=paste the passphrase here"
"C:\Program Files\Git\bin\bash.exe" scripts/restore.sh backups/flux-2027-01-03-2030.dump.gpg
```

It prints the number of rows in each table. It refuses to write into a database that already has
tables, so it cannot overwrite the live one.

**If the live data is really lost:** restore into a new empty database in `flux-live`, then change
`DATABASE_URL` in Render to it. **Also change the `BACKUP_DATABASE_URL` secret in
`flux-ai-backups`** and run the workflow once, or the backups keep copying the old database.

To take a backup by hand, set `BACKUP_DATABASE_URL` and `BACKUP_PASSPHRASE` the same way and run
`"C:\Program Files\Git\bin\bash.exe" scripts/backup.sh`.

## 12. Roll back a bad release

**The server (Render):** your service → **Events** → find the last good deploy → **Rollback**.

- A rollback **turns automatic deploys off**. After fixing the code, turn them on again under
  **Settings** → **Auto-Deploy**.
- On the free plan, only builds from the last 7 days (and the live one) can be restored.
- A rollback does **not** undo a database migration. If the old code cannot work with the newer
  database, fix it with a new release instead. Don't run `alembic downgrade` on the live database.

**The website (Vercel):** project page → **Instant Rollback** → **Confirm**.

- The free plan can go back only to the previous deployment.
- After this, new pushes do **not** go live until you open the deployment tile, click **Manage**
  and promote the new one.

**Deleted data:** Neon can rewind the live database by up to 6 hours (**Restore** in the console).
For anything older, use a backup.

## All environment variables

| Where | Name | Value |
|---|---|---|
| Render | `APP_ENV` | `production` (set by `render.yaml`) |
| Render | `PYTHON_VERSION` | Set by `render.yaml` |
| Render | `JWT_SECRET` | Made by Render. Changing it signs everyone out |
| Render | `DATABASE_URL` | Live Neon string, pooled |
| Render | `GOOGLE_CLIENT_ID` | OAuth client ID |
| Render | `FRONTEND_ORIGINS` | Website address |
| Render | `AI_PROVIDER` | `groq` |
| Render | `AI_API_KEY` | Groq key, optional |
| Render | `SENTRY_DSN` | FastAPI DSN, optional |
| Vercel | `VITE_GOOGLE_CLIENT_ID` | OAuth client ID |
| Vercel | `VITE_SITE_URL` | Website address |
| Vercel | `VITE_SENTRY_DSN` | JavaScript DSN, optional |
| GitHub secret in `flux-ai-backups` | `BACKUP_DATABASE_URL` | Live Neon string |
| GitHub secret in `flux-ai-backups` | `BACKUP_PASSPHRASE` | Your passphrase |

The optional ones (AI limits and so on) are listed in the [README](../README.md#environment-variables).

## What the free plans mean

- Render's server sleeps after 15 idle minutes. The next visit waits about a minute.
- Neon's database sleeps after 5 idle minutes. The server retries until it is awake.
- The daily job for repeating payments needs 24 hours without a sleep, so here it rarely runs. The
  app catches up whenever someone opens it, so nothing is missed.
