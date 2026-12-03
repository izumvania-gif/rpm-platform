# Private RPM 2.0 pilot

Use one single-user installation per pilot participant or facilitator. Put the entire app behind private network access or an authenticated reverse proxy. The workspace role switcher uses one shared application identity.

## Verify the sample workflows

1. Set the runtime database URL, the NextAuth URL for the private hostname, and a fresh NextAuth secret.
2. Run `npm ci`, prepare the database, check existing records with `npm run db:audit:links`, and run `npm run db:seed:pilot` against a disposable pilot database. The sample script adds two fictional products using reserved slugs and skips products it has already added.
3. Build with `npm run build` and start with `npm run start`. Confirm that the gateway covers every app route, including the Company view.
4. Ask each participant to turn interview notes into linked evidence, decide what to do with a hypothesis, and check a feature and its planned extension in Sales.
5. Record whether each task was completed, how long it took, incorrect answers, and workarounds. Use fictional interview notes when checking AI.

## Optional AI connection

Set `AI_API_URL` to the complete chat completions URL, `AI_MODEL` to the provider's model ID, and `AI_API_TOKEN` to the server-side bearer token. Set `AI_JSON_MODE=true` only if the provider supports JSON object mode. Test the Segments onboarding step with a fictional product description. Confirm that there is no database write until the draft is selected and saved.
