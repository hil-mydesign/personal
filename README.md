# Portfolio – Hilmy An Nabhany

A static page (`index.html`) plus one serverless function (`api/portfolio.js`). All content lives in the Notion page **Portfolio CMS**. Edit it there and the site updates in about 5 minutes.

## Deploy (Vercel, free)

1. Put this folder in a GitHub repo, or run `npx vercel` inside it.
2. In Notion, open the **Portfolio CMS** page → `•••` → **Connections** → add your connection (`hilmydesign`). Child databases inherit access.
3. Copy the connection's API token (Settings → Developer tools → Developer connections → open it).
4. Copy the page ID: the last 32 characters of the Portfolio CMS page URL.
5. In Vercel → Settings → Environment Variables:
   - `NOTION_TOKEN` = the API token
   - `NOTION_CMS_PAGE_ID` = the page ID
6. Redeploy. Open `/api/portfolio` on your site to check: it should return JSON with your data. If something is wrong it lists an `errors` field.

If the function fails, the site shows the built-in snapshot, so it never breaks.

## Databases

| Database | One row is | Notes |
|---|---|---|
| **Profile** | You (1 row only) | Intro, contact, Behance, illustration intro, school, education details, skills, tools |
| **Experience** | One job | Company, Role, Period (start and end date; no end date = "Now"), Order, Domain (for the logo), page body = bullets (nested bullets work) |
| **Work** | One project | Name, Summary, Slug, Order, Company, Role, Year, Platform, Tools, Link (prototype), Cover (image), page body = the case study |
| **Recognition** | One award | Title, Issuer, Date |
| **Illustrations** | One image | Image (upload), Order |

Every database except Profile has a **Show** checkbox. Untick it to hide a row without deleting it (Skilvul and the children's book entry are hidden this way). Rows are sorted by **Order** (Recognition by Date, newest first).

New experience or project: add a row, fill the properties, write the body. The Work grid shows 6 per page and adds page buttons automatically.

## Writing a case study (Work row body)

Use Heading 2 for each section (Overview, Problem, Process, Solution, Outcome), then paragraphs, bullets, quotes and images. Lines starting with `//` are private notes and are not shown. Headings with nothing under them are hidden. If the body is empty, the page shows "Coming soon" sections.

## Notes

- Company logos come from Google's favicon service using the **Domain** column. Empty domain shows the company's initial.
- Notion image links expire after about an hour, so the function fetches fresh ones every few minutes. Covers and illustrations only load on the deployed site, not in Claude's preview.
