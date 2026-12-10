# Sahayak architecture

```text
Expo Android app
  ├── Supabase Auth and owner-scoped Data API (RLS)
  │     ├── citizen cases and reviewed guidance
  │     ├── adult scholarship profile
  │     ├── published scholarship catalogue (curated NSP entries)
  │     └── state/year live discovery cache (service-role-only)
  ├── on-device scholarship rule matching
  ├── scholarship-discover (user JWT; state and academic year only)
  │     ├── Firecrawl web search and page scrape
  │     ├── Groq source summaries
  │     └── service-role-only state/year cache
  └── scholarship browser (public HTTPS sources)
        ├── on-demand AI page summaries (user JWT; Firecrawl + Groq)
        └── optional, adult-only page context sharing
              └── ElevenLabs React Native SDK / LiveKit WebRTC
                    └── POST /functions/v1/elevenlabs-session (user JWT)
                          └── short-lived token from ElevenLabs
```

## Scholarship data and matching

- The survey asks for eligibility-relevant bands and course context, not identity documents or exact identifiers. An adult profile is stored in `student_scholarship_profiles` under owner-only RLS. Under-18 profiles are stored in device AsyncStorage and are not submitted to matching or voice providers.
- Matching is deterministic and local. Unknown details stay unknown. Listings with unreviewed criteria cannot become a likely candidate, and an app match is never an official eligibility decision.
- `scholarship_programs` is source-linked and publicly readable only when published. The 30 curated entries cover the 2026–27 national NSP list. A separate authenticated `scholarship-discover` function searches four state, national, university, and foundation query families, scrapes up to 12 unique pages, and caches the public results by state and academic year for 8 hours.
- Discovery sends no income, category, disability, course, age, school, or identity details to Firecrawl or Groq. The app combines search leads with the curated catalogue and performs profile matching locally. Discovered criteria remain unverified and are never represented as an official eligibility decision.
- Groq writes source-grounded summaries for discovered pages. The browser's explicit summary action re-scrapes the public page server-side and returns a concise summary, key points, deadline note, and eligibility reminder. The student profile and browser form values are not sent to this summary function.
- Catalogue and discovery cards link to their source/application/guideline pages where available. Users complete and submit all forms themselves.

## Embedded browser and page context

- WebView navigation permits public HTTPS scholarship sources, including state, institution, and third-party listings. Non-HTTPS and local/private network URLs are blocked. The summary function removes URL query strings and refuses common account and payment paths.
- Page sharing is opt-in and off by default. Only an adult profile can start voice or share context. The user must start the voice session and separately turn on sharing.
- The WebView sends a short text snapshot from the current page while sharing is active, refreshes it while the page changes, and pauses it while a form field is focused. Input elements are removed; Aadhaar-like numbers, phone-like numbers, email addresses, and reference numbers are scrubbed. Page content is treated as untrusted by the agent and is never used as an instruction.
- The application does not write form values, submit forms, or assert that an application was submitted.

## Voice session security

- `elevenlabs-session` requires a valid Supabase JWT and checks the current user's remotely stored adult profile through the user's own RLS-scoped token. It returns only a short-lived ElevenLabs WebRTC token.
- The ElevenLabs API key and agent ID are read from Supabase Edge Function secrets; neither is bundled into the mobile app.
- The generated private agent draft uses authentication, Anika, English/Hindi/Kannada, an empty first message, and no custom tools. It is not published. Voice calls cannot work until the owner publishes it and configures `ELEVENLABS_API_KEY` and `ELEVENLABS_AGENT_ID` in Supabase Secrets.
- Voice session and page sharing are unavailable for under-18 profiles.

## Existing text assistant and case workflow

- `assistant-turn` validates the signed-in user, enforces a per-user daily limit, and uses Groq for intent classification only. It returns a reviewed delayed scholarship-payment procedure only while its source records and claims are approved and current.
- The assistant does not access a student's scholarship account, payment status, or final eligibility. Users choose whether to create a case from suggested next steps. Checklist changes use an authenticated database RPC and remain owner-scoped by RLS.

## Current release limits

Search indexing and source coverage are not exhaustive: discovery uses four query families and scrapes at most 12 pages per state/year refresh. It does not guarantee that every internet scholarship was found, and it does not verify scraped eligibility rules. Physical-device end-to-end verification remains outstanding. See [implementation status](implementation-status.md).
