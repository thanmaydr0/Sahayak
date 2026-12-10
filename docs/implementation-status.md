# Implementation status

Updated: 1 December 2026

## Implemented in source

- Four-step Indian scholarship survey with an explicit age selection, state/district, study and institution details, income band, social/minority category, disability, hosteller, marks, and relevant family circumstances.
- Adult profiles save to Supabase under owner-only RLS. Under-18 profiles remain in AsyncStorage and do not use voice or page sharing. Editing a profile reloads saved answers; switching a saved adult profile to under-18 removes its remote row.
- Local deterministic matching against a source-linked catalogue, with open/closed dates, reasons, unknowns, and non-final statuses.
- Curated application, guideline, and FAQ links plus live web-discovery leads open in the embedded browser on public HTTPS pages.
- `scholarship-discover` searches state, national, institution, and foundation queries through Firecrawl, scrapes up to 12 unique source pages, asks Groq to extract source-grounded summaries, and caches results by domicile state and academic year for 8 hours. Student income, category, disability, course, age, institution, and identity details are not sent to discovery providers.
- Discovery leads have `needs_review` criteria and never become a likely match without reviewed rules. The existing deterministic student-profile match remains on-device.
- `scholarship-summary` re-scrapes a public page after the student explicitly taps Summarize and returns an AI summary, key points, deadline note, and eligibility reminder. The page URL is stripped of query and fragment data; the profile and form values are not sent.
- Optional real-time page text snapshots for adult voice sessions. Sharing is off by default, input elements are omitted, sensitive-looking number/email patterns are scrubbed, and context pauses while a field is focused.
- ElevenLabs React Native and LiveKit WebRTC client integration, microphone permissions, and server-side token exchange.
- Supabase migration `20261201071045_scholarship_discovery_core.sql` applied; 30 published 2026–27 national NSP entries and one enabled source were verified in the hosted database.
- Supabase migration `20261201085006_scholarship_live_discovery_cache.sql` applied. The cache has RLS enabled, no anon/authenticated table access, and service-role access only.
- Authenticated `scholarship-discover` v2 and `scholarship-summary` v1 Edge Functions are active with JWT verification enabled.
- Authenticated `elevenlabs-session` Edge Function deployed as version 1 with JWT verification. It checks the authenticated user's adult profile before requesting a token.
- Existing authenticated `assistant-turn` and case-management workflows remain present.

## ElevenLabs setup

- Agent: **Sahayak Scholarship Guide** (`agent_3301m8r8dakzfeba9m0vxjgxfx2x`). The private draft uses Anika, English/Hindi/Kannada, waits for the student to speak, requires authentication, and has no custom tools. The generated tags were removed from the prompt.
- The agent has not been published. Publishing requires the owner to review/confirm the draft.
- The owner reports that provider secrets are now configured. The connected Supabase account cannot read the secret list, so provider credentials were not inspected. The last known ElevenLabs agent status is a private, unpublished draft; voice requires the agent to be published as well as its server-side secrets.

## Catalogue scope and limitations

- The published catalogue remains 30 national schemes from NSP 2026–27. Live discovery adds state, national, institution, and third-party pages separately; it searches four query families and scrapes at most 12 unique pages per state/year refresh, with an 8-hour cache. Internet indexing and search coverage are not exhaustive.
- Discovered eligibility rules remain `needs_review`; AI summaries are explanations of source text, not proof of current eligibility or an official decision.
- Review current dates and scheme criteria on the authority's page before applying. Some NSP pages refer to older scheme documents.

## Verification completed

- `npx tsc --noEmit` passed.
- `npx expo lint` passed with no warnings.
- `npx expo-doctor` passed all 20 checks.
- `npx expo export --platform android` completed successfully (Android bundle exported).
- `scholarship-discover` and `scholarship-summary` were each checked at the gateway without a JWT and returned HTTP 401 as expected.
- The version-code-5 production APK build was submitted to EAS and is running: [build 99945f0c-975f-4ed3-959b-6f906be2913e](https://expo.dev/accounts/thanmaydr0/projects/sahayak/builds/99945f0c-975f-4ed3-959b-6f906be2913e).
- Supabase project issues query returned a warning that leaked-password protection is disabled; security, performance, and health checks completed.
- Supabase listing reports all four Edge Functions as active. Provider-backed discovery, summaries, and voice were not exercised with a signed-in student session from this environment.
- `npm audit --omit=dev` reports four moderate transitive findings through the current Expo 58/fingerprint dependency tree; no safe in-range fix was available from `npm audit fix` dry-run.

## Release blockers

- Install the finished APK on an Android device and verify sign-in, survey create/edit, state-based live discovery, source summaries, browser navigation, microphone permission, live voice, context opt-in/pause, and call ending end to end.
- If voice does not connect, publish the private ElevenLabs draft and keep `ELEVENLABS_API_KEY` and `ELEVENLABS_AGENT_ID` in Supabase secrets only.
- The existing production-profile APK (version code 3, build `5f2c4026-77fa-43b6-88cd-be465fd171fc`) predates these features and is not the release candidate for this work.
- Do not describe the crawler as exhaustive: query engines and public pages can omit active programs, and scraped criteria need authority confirmation.
- Enable Supabase leaked-password protection before public release.

These checks establish TypeScript correctness, lint cleanliness, Expo config compatibility, and successful JS bundling. They do not prove zero runtime defects or a production-ready end-to-end release.
