-- the Privacy Policy names Google (Gemini) among the service providers, because an admin's Ask
-- question is read by Gemini wherever the GEMINI_API_KEY secret is set. The code defaults already
-- carry the new line; this puts it into the saved page_content row, which the page shows instead of
-- the defaults. It must run before a GEMINI_API_KEY is set.
--
-- A plain text insert after the OneSignal line of section 3, over the row's JSON, in the two shapes
-- the clause can have: plain text (a "- " bullet; "\n" below is JSON's own newline escape, kept
-- literal by standard_conforming_strings) or HTML from the rich-text editor (an <li>). A row that
-- already names Gemini, or does not hold the OneSignal line (an admin rewrote it), is left
-- alone. The new line holds no double quote and no backslash, so the JSON stays valid. Moves *Last
-- Updated* too.

-- Plain text clause.
UPDATE public.page_content
SET content = jsonb_set(
      replace(
        content::text,
        '- OneSignal: push notifications, only if you turn them on',
        '- OneSignal: push notifications, only if you turn them on\n- Google (Gemini): helps the Ask box in our admin panel understand the questions our staff type, so it can choose which answer to show. Before a question is sent, the names of members we recognise are replaced with codes, and phone numbers and email addresses are removed. No member records are sent. Because we use Google''s free service, Google may keep these questions and use them to improve its products.'
      )::jsonb,
      '{last_updated}',
      to_jsonb('2026-11-06'::text)
    )
WHERE page_slug = 'privacy'
  AND section_key = 'privacy_content'
  AND strpos(content::text, '- OneSignal: push notifications, only if you turn them on') > 0
  AND strpos(content::text, 'Google (Gemini)') = 0;

-- Rich-text clause.
UPDATE public.page_content
SET content = jsonb_set(
      replace(
        content::text,
        'OneSignal: push notifications, only if you turn them on</li>',
        'OneSignal: push notifications, only if you turn them on</li><li>Google (Gemini): helps the Ask box in our admin panel understand the questions our staff type, so it can choose which answer to show. Before a question is sent, the names of members we recognise are replaced with codes, and phone numbers and email addresses are removed. No member records are sent. Because we use Google''s free service, Google may keep these questions and use them to improve its products.</li>'
      )::jsonb,
      '{last_updated}',
      to_jsonb('2026-11-06'::text)
    )
WHERE page_slug = 'privacy'
  AND section_key = 'privacy_content'
  AND strpos(content::text, 'OneSignal: push notifications, only if you turn them on</li>') > 0
  AND strpos(content::text, 'Google (Gemini)') = 0;
