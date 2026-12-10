// The docs site's page shell (ADR-0036): a site header, a nav of sections and pages, and the
// page's content in a column at a readable measure. Page UI is Nowind (ADR-0025): the
// stylesheet is copied into the site, so the built site needs nothing outside it.
import { escapeHtml } from './markdown.mjs';

export const SITE_NAME = 'Flecker';

const LINK =
  'flex items-center min-h-8 py-1 px-3 rounded-sm no-underline text-base fg-neutral-12 hover:bg-accent-1-4 hover:fg-accent-1-11 current:bg-accent-1-9 current:fg-accent-1-contrast';

/**
 * Renders one page.
 * - `title`: the page title (the tab shows "title · Flecker").
 * - `body`: the page's HTML, from the Markdown renderer or a template.
 * - `nav`: `[{ label, pages: [{ href, label }] }]`, sections of links from the site root.
 * - `current`: the href of this page in `nav`, marked `aria-current="page"`.
 * - `root`: the path from this page to the site root (`''` or `'../'`), for the stylesheet.
 * - `head`: extra HTML for `<head>` (an import map, for pages with live examples).
 * - `wide`: let the content use the full column (a grid of tiles) instead of the reading
 *   measure; its text blocks keep the measure with `max-w-text` of their own.
 */
export function page({ title, body, nav = [], current, root = '', head = '', wide = false }) {
  const fullTitle = title === SITE_NAME ? title : `${title} · ${SITE_NAME}`;
  const here = nav.flatMap((section) => section.pages).find((p) => p.href === current)?.label;
  const sections = nav
    .map(
      (section) => `            <div class="flex flex-col gap-1">
              <span class="px-3 text-xs font-mono font-medium uppercase tracking-widest fg-neutral-11">${escapeHtml(section.label)}</span>
${section.pages
  .map(
    (p) =>
      `              <a href="${escapeHtml(root + p.href)}" aria-current="${p.href === current ? 'page' : 'false'}" class="${LINK}">${escapeHtml(p.label)}</a>`,
  )
  .join('\n')}
            </div>`,
    )
    .join('\n');
  return `<!doctype html>
<html lang="en" class="dark">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(fullTitle)}</title>
    <link rel="stylesheet" href="${root}nowind.min.css" />${head ? `\n    ${head.trim()}` : ''}
  </head>
  <body class="bg-neutral-1 fg-neutral-12">
    <header class="flex items-center gap-4 px-6 py-4 border-b border-neutral-4">
      <a href="${root}index.html" class="no-underline text-base font-semibold fg-neutral-12">${SITE_NAME}</a>
      <span class="text-sm font-mono fg-neutral-11">docs</span>
    </header>
    <div class="grid grid-cols-12 gap-x-6 px-6">
      <nav aria-label="Site" class="col-span-12 md:col-span-3 lg:col-span-2 pt-4 md:py-8">
        <!-- A disclosure (Nowind's accordion pattern): open on wide screens, closed on phones. -->
        <details id="site-nav">
          <summary class="flex items-center justify-between gap-4 px-3 py-2 list-none cursor-pointer text-sm font-medium hover:fg-accent-1-11">
            <span>Contents<span class="fg-neutral-11">${here ? ` · ${escapeHtml(here)}` : ''}</span></span>
            <i class="icon caret fg-neutral-11" aria-hidden="true"></i>
          </summary>
          <div class="flex flex-col gap-6 pt-4">
${sections}
          </div>
        </details>
        <script>
          // Before first paint: open on wide screens (Nowind's md breakpoint), closed on phones.
          document.getElementById('site-nav').open = matchMedia('(min-width: 768px)').matches;
        </script>
      </nav>
      <main id="content" class="col-span-12 md:col-span-9 lg:col-span-10 min-w-0 py-8">
        <article class="flex flex-col gap-4${wide ? '' : ' max-w-text'}">
${body}
        </article>
      </main>
    </div>
  </body>
</html>
`;
}
