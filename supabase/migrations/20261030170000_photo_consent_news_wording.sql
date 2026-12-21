-- Photo consent wording for News & Events: the code defaults already carry it; this puts it into the
-- saved page_content rows, which the pages show instead of the defaults.
-- A plain text replacement over the row's JSON, so it finds the sentence whether the clause
-- is still old plain text, a bullet in a list, or HTML from the rich-text editor. A row that
-- does not hold the old sentence (an admin rewrote it) is left alone.
-- Neither sentence contains a quote or a backslash, so the JSON stays valid.

-- Privacy Policy, section 13 (Data Privacy Policy): moves *Last Updated* too.
UPDATE public.page_content
SET content = jsonb_set(
      replace(
        content::text,
        'Photos and video: see Media Consent in our Terms (section 31).',
        'Photos and video: the academy may feature you in photos or video, including news on our website and social media — see Media Consent in our Terms (section 31). You can switch this off at any time under Privacy in the member portal.'
      )::jsonb,
      '{last_updated}',
      to_jsonb('2026-10-30'::text)
    )
WHERE page_slug = 'privacy'
  AND section_key = 'privacy_content'
  AND strpos(content::text, 'Photos and video: see Media Consent in our Terms (section 31).') > 0;

-- Member Policy, Rules of Membership.
UPDATE public.page_content
SET content = replace(
      content::text,
      'Photos and video may be used to promote the academy; tell a staff member',
      'Photos and video may be used to promote the academy, including news on our website and social media; tell a staff member'
    )::jsonb
WHERE page_slug = 'member-policy'
  AND section_key = 'policies'
  AND strpos(content::text, 'Photos and video may be used to promote the academy; tell a staff member') > 0;
