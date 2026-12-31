# Run and deploy

## Local Windows (PowerShell)

From the project folder, with Python 3.12 installed:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements-dev.txt
Copy-Item .env.example .env
python -m uvicorn app:app --env-file .env
```

Open http://127.0.0.1:8000. The packaged frontend is ready; Node is not required unless editing the frontend. With no credentials, use Reference and adversarial coded agents. Fill in the local .env for live agents and restart the server. Never commit it.

## Model settings

This application expects an OpenAI-compatible chat-completions endpoint with function/tool calls. Use your existing working provider/model and its actual quota. The template is an example, not a guarantee of model availability. Rate pacing is shared per process; a model decision may need a retry. At 5 RPM, even 30 tool decisions can require several minutes. Request and total-run deadlines are different. The app caps the run deadline at 1,800 seconds. Do not launch multiple benchmark runs simultaneously with the same quota.

Future AGI tracing is optional; supply FI_API_KEY and FI_SECRET_KEY to enable it. Check /api/health and the Future AGI project after a trial.

## Public demo / Render

1. Create a Git repository from the contents of this folder, not the ZIP or your original local environment.
2. Confirm `.env`, virtual environments, caches and local databases are not tracked. Commit the source, lockfile, built frontend and evidence JSON.
3. Connect the repository to a Docker web service using the included Dockerfile and render.yaml as configuration. The service listens on the host-provided PORT.
4. Keep the public demo keyless by default. The coded agents and the labelled recorded example are sufficient to demonstrate the environment. If live model access is necessary, configure secrets as the hosting provider's private environment variables, limit access or add authentication, and set MODEL_RUNS_PER_DAY=5 and conservative pacing. Do not publish API keys, even in screenshots. A daily limit alone does not prevent abuse.
5. Leave ALLOW_LOCAL_AGENTS=0 on an internet-facing deployment. Use local agents only in a trusted local development environment. The remote-agent endpoint restricts private IPs and redirects, but the project has not undergone a production security audit.
6. Verify /api/health, a Reference PASS, an intentionally cheating FAIL, and evidence fingerprint verification. Test the deployed link from a clean browser.

The local database and in-memory sessions are not durable on an ephemeral hosting filesystem; the supplied recorded frontend evidence stays in the repository. Do not claim this research prototype is production-grade.
