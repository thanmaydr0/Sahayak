-- Centralized RSS-first + targeted-cache domain news ingestion schema.
-- Feeds are polled globally per domain (never per-user), keeping scraping costs O(sources).

create table if not exists public.news_sources (
  id uuid primary key default gen_random_uuid(),
  source_slug text not null unique check (source_slug ~ '^[a-z0-9-]{2,80}$'),
  name text not null check (char_length(name) between 2 and 120),
  domain_slug text not null check (
    domain_slug in (
      'cse_it',
      'ece_eee',
      'civil_arch',
      'mechanical',
      'biotech_med',
      'healthcare',
      'sports',
      'scholarships_policy',
      'startups_careers',
      'abroad_admissions'
    )
  ),
  fetch_method text not null default 'rss' check (fetch_method in ('rss', 'atom', 'json_feed', 'firecrawl')),
  feed_url text not null check (feed_url ~ '^https://'),
  poll_interval_minutes integer not null default 60 check (poll_interval_minutes between 15 and 1440),
  trust_tier text not null default 'industry_publication' check (
    trust_tier in ('official_portal', 'official_blog', 'industry_publication', 'community_curated')
  ),
  last_fetched_at timestamptz,
  last_status text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.domain_news_items (
  id uuid primary key default gen_random_uuid(),
  source_id uuid references public.news_sources(id) on delete set null,
  source_name text not null check (char_length(source_name) between 2 and 120),
  url_hash text not null unique check (char_length(url_hash) between 8 and 128),
  canonical_url text not null check (canonical_url ~ '^https://'),
  title text not null check (char_length(title) between 4 and 320),
  domain_slug text not null check (
    domain_slug in (
      'cse_it',
      'ece_eee',
      'civil_arch',
      'mechanical',
      'biotech_med',
      'healthcare',
      'sports',
      'scholarships_policy',
      'startups_careers',
      'abroad_admissions'
    )
  ),
  category_tag text not null default 'industry_trend' check (
    category_tag in (
      'ai_launch',
      'software_tool',
      'hardware_chip',
      'design_infra_tool',
      'industry_trend',
      'policy_notice',
      'internship_drive',
      'research_breakthrough'
    )
  ),
  raw_excerpt text check (raw_excerpt is null or char_length(raw_excerpt) <= 1200),
  student_summary text not null check (char_length(student_summary) between 10 and 600),
  why_it_matters text check (why_it_matters is null or char_length(why_it_matters) <= 320),
  published_at timestamptz not null default now(),
  fetched_at timestamptz not null default now()
);

create index if not exists domain_news_domain_published_idx
  on public.domain_news_items (domain_slug, published_at desc);

create table if not exists public.user_news_bookmarks (
  user_id uuid not null references auth.users(id) on delete cascade,
  news_id uuid not null references public.domain_news_items(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, news_id)
);

alter table public.news_sources enable row level security;
alter table public.domain_news_items enable row level security;
alter table public.user_news_bookmarks enable row level security;

create policy "Active news sources are readable"
  on public.news_sources for select to anon, authenticated
  using (is_active = true);

create policy "Domain news items are readable"
  on public.domain_news_items for select to anon, authenticated
  using (true);

create policy "Users can read own news bookmarks"
  on public.user_news_bookmarks for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can add own news bookmarks"
  on public.user_news_bookmarks for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can remove own news bookmarks"
  on public.user_news_bookmarks for delete to authenticated
  using ((select auth.uid()) = user_id);

grant select on public.news_sources, public.domain_news_items to anon, authenticated;
grant select, insert, delete on public.user_news_bookmarks to authenticated;
grant all on public.news_sources, public.domain_news_items, public.user_news_bookmarks to service_role;

-- Curated RSS/Atom/JSON feeds first (zero scraping credit cost), with sensible polling windows.
insert into public.news_sources
  (source_slug, name, domain_slug, fetch_method, feed_url, poll_interval_minutes, trust_tier)
values
  ('google-developers-blog', 'Google Developers Blog', 'cse_it', 'rss', 'https://developers.googleblog.com/feeds/posts/default?alt=rss', 45, 'official_blog'),
  ('github-blog', 'GitHub Blog & Changelog', 'cse_it', 'rss', 'https://github.blog/feed/', 45, 'official_blog'),
  ('huggingface-blog', 'Hugging Face AI Blog', 'cse_it', 'rss', 'https://huggingface.co/blog/feed.xml', 60, 'official_blog'),
  ('hackernews-frontpage', 'Hacker News Top Tech & Tools', 'cse_it', 'rss', 'https://hnrss.org/frontpage?points=150', 30, 'community_curated'),

  ('hackaday-hardware', 'Hackaday Embedded & Electronics', 'ece_eee', 'rss', 'https://hackaday.com/feed/', 60, 'industry_publication'),
  ('ieee-spectrum-tech', 'IEEE Spectrum Technology & Semiconductors', 'ece_eee', 'rss', 'https://spectrum.ieee.org/feeds/feed.rss', 60, 'industry_publication'),
  ('eetimes-semiconductor', 'EE Times Electronics & Embedded', 'ece_eee', 'rss', 'https://www.eetimes.com/feed/', 90, 'industry_publication'),

  ('archdaily-tools', 'ArchDaily Architecture & Design Tech', 'civil_arch', 'rss', 'https://www.archdaily.com/rss', 60, 'industry_publication'),
  ('autodesk-aec-blog', 'Autodesk Construction & BIM Innovation', 'civil_arch', 'rss', 'https://www.autodesk.com/blogs/construction/feed/', 90, 'official_blog'),

  ('who-health-news', 'WHO Global Public Health Updates', 'healthcare', 'rss', 'https://www.who.int/rss-feeds/news-english.xml', 120, 'official_portal'),
  ('nih-research-matters', 'NIH Biomedical & Health Research', 'healthcare', 'rss', 'https://www.nih.gov/news-events/news-releases/feed.xml', 120, 'official_portal'),

  ('espn-india-sports', 'ESPN India Sports News', 'sports', 'rss', 'https://www.espn.in/espn/rss/news', 60, 'industry_publication'),
  ('olympics-athlete-news', 'Olympics & World Sport Updates', 'sports', 'rss', 'https://olympics.com/en/rss/news', 120, 'official_portal'),

  ('startup-inc42-india', 'Inc42 India Startups & Hiring', 'startups_careers', 'rss', 'https://inc42.com/feed/', 60, 'industry_publication'),
  ('study-eu-abroad-news', 'Study.eu & European Admissions Guide', 'abroad_admissions', 'rss', 'https://www.study.eu/blog/feed', 180, 'industry_publication'),
  ('pib-education-india', 'PIB India Ministry of Education', 'scholarships_policy', 'rss', 'https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3', 120, 'official_portal')
on conflict (source_slug) do update set
  name = excluded.name,
  domain_slug = excluded.domain_slug,
  fetch_method = excluded.fetch_method,
  feed_url = excluded.feed_url,
  poll_interval_minutes = excluded.poll_interval_minutes,
  trust_tier = excluded.trust_tier,
  is_active = true;
