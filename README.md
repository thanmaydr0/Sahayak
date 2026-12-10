# Sahayak

Sahayak is an Expo Android app for Indian scholarship discovery and citizen-service case tracking. Scholarship profiles are matched on the device against a source-linked catalogue; authenticated profile data for adults is stored in Supabase with row-level security. Under-18 matching profiles stay on the device.

## Scholarship feature status

- The onboarding survey captures domicile, study level and course, institution type, marks band, income band, social category, minority community, disability band, hosteller status, and selected family circumstances. It does not request date of birth, Aadhaar, bank details, passwords, OTPs, roll numbers, or application IDs.
- The catalogue combines 30 curated NSP listings with live Firecrawl searches for state, national, university, and foundation scholarships. Each state/year refresh scrapes up to 12 unique pages and caches results for 8 hours; it is broad discovery, not a guarantee that every scholarship on the internet was found.
- Groq generates source-grounded summaries for discovered pages, and the embedded browser can summarize the currently open public page on demand. Scraped eligibility is always marked for review; only curated, reviewed rules can produce a likely match. Results are leads, not official eligibility decisions.
- Live discovery sends only the selected domicile state and academic year to the search provider. Eligibility matching remains on-device. The browser permits public HTTPS source pages. Voice page-context sharing remains off by default and requires an adult user to opt in during an active session; inputs are omitted, sensitive-looking numbers and emails are scrubbed, and sharing pauses while a field is focused.
- Live discovery and server-side page summaries require `FIRECRAWL_API_KEY` and `GROQ_API_KEY` as Supabase Edge Function secrets. Provider credentials are never included in the APK.

## ElevenLabs voice status

- A private Sahayak agent draft exists in ElevenLabs. It uses Anika, English, Hindi, and Kannada; waits for the student to speak; requires authentication; and has no custom tools. It has not been published.
- The authenticated `elevenlabs-session` Supabase Edge Function is deployed with JWT verification. It checks the signed-in user's adult profile and requests a short-lived WebRTC token without exposing the ElevenLabs key to the app.
- Voice activation requires a published ElevenLabs agent and `ELEVENLABS_API_KEY` plus `ELEVENLABS_AGENT_ID` in Supabase Edge Function secrets. These values must remain server-side.

## Current Supabase services

- `assistant-turn` remains the hosted English text assistant for reviewed delayed scholarship-payment guidance. It does not decide eligibility or inspect an application account.
- The scholarship catalogue and private profile tables are protected by RLS. The published catalogue retains 30 curated NSP entries; live web results are held in a state/year cache with RLS enabled and access limited to `service_role`.
- Supabase's current security checks report that leaked-password protection is disabled. Enable it in Supabase Auth settings before public release.

## Development and verification

From `mobile/`:

```powershell
npm install
npx expo start
npx tsc --noEmit
npx expo lint
npx expo-doctor
npx expo export --platform android
```

The EAS `production` profile builds an internally distributed APK; the `store` profile builds an Android App Bundle. The project has production EAS variables for the Supabase URL, publishable key, and function base URL.

Static checks pass for source changes. A physical Android install is still required to validate provider-backed discovery, voice, and browser behavior on a real device.

## Repository layout

- `mobile/`: Expo SDK 58, React Native, Expo Router, Supabase Auth/Data API, embedded WebView, and ElevenLabs/LiveKit client.
- `database/supabase/migrations/`: schema, RLS, rate limiting, reviewed guidance, and scholarship catalogue.
- `database/supabase/functions/`: authenticated Supabase Edge Functions.
- `backend/`: local FastAPI development service.
- `docs/`: implementation status and architecture.

Keep Supabase service keys, Groq keys, and ElevenLabs keys server-side. Only the Supabase URL and publishable key belong in the Expo app; RLS is required for client data access.
