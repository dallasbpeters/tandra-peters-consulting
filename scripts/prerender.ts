/**
 * Post-build static prerender for the SPA.
 *
 * AI crawlers (GPTBot, ClaudeBot, PerplexityBot, Google-Extended) and many
 * bots do not execute JS, so a pure client-rendered SPA serves them an empty
 * `<div id="root">`. This script reads the built `dist/index.html` and writes
 * a static HTML file per route with:
 *   - route-specific <title>, meta description, canonical, OG/Twitter tags
 *   - schema.org JSON-LD (RoofingContractor + Person on home; Article + FAQPage
 *     on article pages) baked into <head>
 *   - a server-rendered text summary inside #root so non-JS agents get real,
 *     readable content (React hydrates over it on load)
 *
 * It also emits `dist/llms.txt`, an agent-readable index of the site.
 *
 * Run via tsx (see package.json `build` / `build:vercel`). Network failures to
 * Sanity are non-fatal: static routes are still prerendered.
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createClient } from "@sanity/client";

import {
  BUSINESS,
  buildLocalBusinessSchema,
  buildPersonSchema,
  normalizeOrigin,
  PERSON,
  SERVICE_AREAS,
  SERVICES,
} from "../server/seo/businessInfo.js";

const repoRoot = path.dirname(import.meta.dirname);
const distDir = path.join(repoRoot, "dist");

// Module-level regex constants (avoids re-compilation on every call).
const RE_WHITESPACE = /\s+/g;
const RE_TITLE_TAG = /<title>[\s\S]*?<\/title>/;
// `\s+` after the tag name: the template formats long tags across lines
// (`<meta\n  name="description"`), which a literal space would never match.
const RE_META_DESCRIPTION = /<meta\s+name="description"[\s\S]*?\/>/;
const RE_LINK_CANONICAL = /<link\s+rel="canonical"[^>]*\/>/;
const RE_OG_TITLE = /<meta\s+property="og:title"[^>]*\/>/;
const RE_OG_DESCRIPTION = /<meta\s+property="og:description"[\s\S]*?\/>/;
const RE_OG_URL = /<meta\s+property="og:url"[^>]*\/>/;
const RE_TWITTER_TITLE = /<meta\s+name="twitter:title"[^>]*\/>/;
const RE_TWITTER_DESCRIPTION = /<meta\s+name="twitter:description"[\s\S]*?\/>/;
const RE_DIV_ROOT = /<div id="root"><\/div>/;
const RE_LEADING_SLASH = /^\//;

const ORIGIN = normalizeOrigin(process.env.VITE_SITE_URL);

const SANITY = {
  apiVersion: "2026-05-29",
  dataset: "production",
  projectId: "7irm699i",
};

const escapeHtml = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const escapeAttr = (value: string): string => escapeHtml(value);

/** Minimal Portable Text → plain text (build script can't use browser deps). */
const portableToPlain = (blocks: unknown): string => {
  if (typeof blocks === "string") {
    return blocks;
  }
  if (!Array.isArray(blocks)) {
    return "";
  }
  return blocks
    .filter((b): b is { _type?: string; children?: { text?: string }[] } =>
      Boolean(b)
    )
    .filter((b) => b._type === "block")
    .map((b) => (b.children ?? []).map((c) => c.text ?? "").join(""))
    .join("\n\n")
    .trim();
};

const truncate = (value: string, max: number): string => {
  const clean = value.replace(RE_WHITESPACE, " ").trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
};

type Jsonable = Record<string, unknown>;

const jsonLdTag = (data: Jsonable): string =>
  `<script type="application/ld+json">${JSON.stringify(data).replaceAll("</", "<\\/")}</script>`;

interface PageMeta {
  /** Server-rendered, human/agent-readable body injected into #root. */
  bodyHtml: string;
  description: string;
  jsonLd: Jsonable[];
  /** Route path, e.g. "/" or "/articles/foo". */
  route: string;
  title: string;
}

interface PostDoc {
  _updatedAt?: string;
  authorName?: string;
  body?: unknown;
  category?: string;
  excerpt?: string;
  image?: string;
  publishedAt?: string;
  seoDescription?: string;
  slug?: string;
  title?: string;
}

interface FaqItem {
  answer?: unknown;
  question?: string;
}

interface HomeDoc {
  faqItems?: FaqItem[];
  seoDescription?: string;
  seoTitle?: string;
}

interface SeoDoc {
  seoDescription?: string;
  seoTitle?: string;
}

interface ArticlesPageDoc extends SeoDoc {
  pageTitle?: string;
}

interface FaqSectionDoc {
  intro?: unknown;
  items?: FaqItem[];
  title?: string;
}

interface InsuranceFaqsDoc extends SeoDoc {
  claimsFaq?: FaqSectionDoc;
  supplementsFaq?: FaqSectionDoc;
}

interface RoofInspectionHotspotDoc {
  calloutBody?: unknown;
  calloutTitle?: string;
  label?: string;
}

interface RoofInspectionDoc extends SeoDoc {
  roofInspection?: {
    hotspots?: RoofInspectionHotspotDoc[];
    lede?: string;
    subtitle?: string;
    titleLine1?: string;
    titleLine2?: string;
  };
}

interface SanityContent {
  articlesPage: ArticlesPageDoc | null;
  home: HomeDoc | null;
  insuranceFaqs: InsuranceFaqsDoc | null;
  posts: PostDoc[];
  roofInspection: RoofInspectionDoc | null;
}

const EMPTY_CONTENT: SanityContent = {
  articlesPage: null,
  home: null,
  insuranceFaqs: null,
  posts: [],
  roofInspection: null,
};

const DEFAULT_TITLE =
  "Tandra Peters | Birdcreek Roofing Consultant | Austin, TX";
const DEFAULT_DESCRIPTION =
  "Birdcreek Roofing consultant in Austin: roof assessments, insurance claim advocacy, and project oversight from consultation through Texas installation.";
const ARTICLES_DEFAULT_TITLE = "Articles | Tandra Peters Roofing Consulting";
const ARTICLES_DEFAULT_DESCRIPTION =
  "I write plain-language guides on roof replacement, inspections, insurance claims, and Texas weather to help Austin homeowners decide with confidence.";
const INSURANCE_FAQS_DEFAULT_TITLE = "Insurance Claim FAQ | Tandra Peters";
const INSURANCE_FAQS_DEFAULT_DESCRIPTION =
  "Answers on Texas insurance claims—loss sheets, ACV checks, recoverable depreciation, supplements, denied claims, and how Birdcreek handles payments.";
const ROOF_INSPECTION_DEFAULT_TITLE = "Roof Inspection | Tandra Peters";
const ROOF_INSPECTION_DEFAULT_DESCRIPTION =
  "Walk through the seven places I check on every residential roof — ridge, field shingles, underlayment, sheathing, drip edge, and soffit & fascia.";

const ROOF_INSPECTION_PROJECTION = `{
  titleLine1, titleLine2, subtitle, lede,
  hotspots[]{ label, calloutTitle, calloutBody }
}`;

const fetchSanity = async (): Promise<SanityContent> => {
  try {
    const client = createClient({ ...SANITY, useCdn: true });
    const [posts, home, articlesPage, insuranceFaqs, roofInspection] =
      await Promise.all([
        client.fetch<PostDoc[]>(
          `*[_type == "post" && defined(slug.current)] | order(publishedAt desc){
          "slug": slug.current, title, excerpt, seoDescription, authorName,
          category, publishedAt, _updatedAt, "image": image.asset->url, body
        }`
        ),
        client.fetch<HomeDoc | null>(
          `*[_type == "homePage"][0]{
          seoTitle, seoDescription, "faqItems": faq.items[]{question, answer}
        }`
        ),
        client.fetch<ArticlesPageDoc | null>(
          `*[_id == "articlesPage"][0]{ pageTitle, seoTitle, seoDescription }`
        ),
        client.fetch<InsuranceFaqsDoc | null>(
          `*[_id == "insuranceFaqsPage"][0]{
          seoTitle, seoDescription,
          claimsFaq{ title, intro, items[]{question, answer} },
          supplementsFaq{ title, intro, items[]{question, answer} }
        }`
        ),
        client.fetch<RoofInspectionDoc | null>(
          `*[_id == "roofInspectionsPage"][0]{
          seoTitle, seoDescription,
          "roofInspection": coalesce(
            roofInspection,
            *[_id == "homePage"][0].roofInspection
          ) ${ROOF_INSPECTION_PROJECTION}
        }`
        ),
      ]);
    return {
      articlesPage: articlesPage ?? null,
      home: home ?? null,
      insuranceFaqs: insuranceFaqs ?? null,
      posts: posts ?? [],
      roofInspection: roofInspection ?? null,
    };
  } catch (error) {
    console.warn(
      "[prerender] Sanity fetch failed; prerendering static routes only.",
      error instanceof Error ? error.message : error
    );
    return EMPTY_CONTENT;
  }
};

/** Sanity value when it's a non-empty string, otherwise the fallback. */
const cmsText = (value: string | undefined, fallback: string): string =>
  value?.trim() || fallback;

const faqPageSchema = (items: FaqItem[]): Jsonable | null => {
  const entries = items
    .map((item) => ({
      a: portableToPlain(item.answer),
      q: (item.question ?? "").trim(),
    }))
    .filter((entry) => entry.q && entry.a);
  if (entries.length === 0) {
    return null;
  }
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: entries.map((entry) => ({
      "@type": "Question",
      acceptedAnswer: { "@type": "Answer", text: entry.a },
      name: entry.q,
    })),
  };
};

const homePage = (home: HomeDoc | null): PageMeta => {
  const jsonLd: Jsonable[] = [
    buildLocalBusinessSchema(ORIGIN),
    buildPersonSchema(ORIGIN),
  ];
  const faq = home?.faqItems ? faqPageSchema(home.faqItems) : null;
  if (faq) {
    jsonLd.push(faq);
  }

  const serviceList = SERVICES.map(
    (s) =>
      `<li><strong>${escapeHtml(s.name)}:</strong> ${escapeHtml(s.description)}</li>`
  ).join("");
  const areaList = SERVICE_AREAS.map(
    (a) => `<li>${escapeHtml(a.city)} (${escapeHtml(a.county)})</li>`
  ).join("");

  return {
    bodyHtml: `<main>
      <h1>${escapeHtml(PERSON.name)} — ${escapeHtml(PERSON.jobTitle)}, ${escapeHtml(PERSON.worksFor)}</h1>
      <p>${escapeHtml(PERSON.description)}</p>
      <h2>Services</h2>
      <ul>${serviceList}</ul>
      <h2>Service area</h2>
      <ul>${areaList}</ul>
      <p>Contact: <a href="tel:${escapeAttr(BUSINESS.telephone)}">${escapeHtml(BUSINESS.telephone)}</a> ·
      <a href="mailto:${escapeAttr(BUSINESS.email)}">${escapeHtml(BUSINESS.email)}</a></p>
    </main>`,
    description: home?.seoDescription?.trim() || DEFAULT_DESCRIPTION,
    jsonLd,
    route: "/",
    title: home?.seoTitle?.trim() || DEFAULT_TITLE,
  };
};

const articlesIndexPage = (
  posts: PostDoc[],
  page: ArticlesPageDoc | null
): PageMeta => {
  const items = posts
    .map((post) => {
      const slug = post.slug?.trim();
      if (!slug) {
        return "";
      }
      const desc = post.seoDescription || post.excerpt || "";
      return `<li><a href="/articles/${escapeAttr(slug)}">${escapeHtml(
        post.title ?? slug
      )}</a>${desc ? ` — ${escapeHtml(truncate(desc, 200))}` : ""}</li>`;
    })
    .filter(Boolean)
    .join("");

  return {
    bodyHtml: `<main><h1>${escapeHtml(cmsText(page?.pageTitle, "Articles"))}</h1><ul>${items || "<li>Articles coming soon.</li>"}</ul></main>`,
    description: cmsText(page?.seoDescription, ARTICLES_DEFAULT_DESCRIPTION),
    jsonLd: [
      {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        isPartOf: { "@type": "WebSite", name: BUSINESS.legalName, url: ORIGIN },
        name: "Articles",
        url: `${ORIGIN}/articles`,
      },
    ],
    route: "/articles",
    title: cmsText(page?.seoTitle, ARTICLES_DEFAULT_TITLE),
  };
};

/**
 * FAQ section as Q&A HTML. The first section on the page passes its title as
 * the page H1, so it skips its own H2 to keep the heading order clean.
 */
const faqSectionHtml = (
  section: FaqSectionDoc | undefined,
  { withHeading }: { withHeading: boolean }
): string => {
  const entries = (section?.items ?? [])
    .map((item) => ({
      a: portableToPlain(item.answer),
      q: (item.question ?? "").trim(),
    }))
    .filter((entry) => entry.q && entry.a);
  if (entries.length === 0) {
    return "";
  }
  const intro = portableToPlain(section?.intro);
  const questionTag = withHeading ? "h3" : "h2";
  const heading =
    withHeading && section?.title
      ? `<h2>${escapeHtml(section.title)}</h2>`
      : "";
  return `<section>
      ${heading}
      ${intro ? `<p>${escapeHtml(intro)}</p>` : ""}
      ${entries
        .map(
          (entry) =>
            `<${questionTag}>${escapeHtml(entry.q)}</${questionTag}><p>${escapeHtml(entry.a)}</p>`
        )
        .join("")}
    </section>`;
};

const insuranceFaqsPage = (doc: InsuranceFaqsDoc | null): PageMeta => {
  const faq = faqPageSchema([
    ...(doc?.claimsFaq?.items ?? []),
    ...(doc?.supplementsFaq?.items ?? []),
  ]);
  return {
    bodyHtml: `<main>
      <h1>${escapeHtml(cmsText(doc?.claimsFaq?.title, "Insurance claim FAQ"))}</h1>
      ${faqSectionHtml(doc?.claimsFaq, { withHeading: false })}
      ${faqSectionHtml(doc?.supplementsFaq, { withHeading: true })}
    </main>`,
    description: cmsText(
      doc?.seoDescription,
      INSURANCE_FAQS_DEFAULT_DESCRIPTION
    ),
    jsonLd: faq ? [faq] : [],
    route: "/insurance-faqs",
    title: cmsText(doc?.seoTitle, INSURANCE_FAQS_DEFAULT_TITLE),
  };
};

const roofInspectionPage = (doc: RoofInspectionDoc | null): PageMeta => {
  const section = doc?.roofInspection;
  const heading = [
    cmsText(section?.titleLine1, "The"),
    cmsText(section?.titleLine2, "Inspection."),
  ].join(" ");
  const subtitle = cmsText(
    section?.subtitle,
    "Seven things I check on every roof."
  );
  const checks = (section?.hotspots ?? [])
    .map((spot) => {
      const name = (spot.calloutTitle || spot.label || "").trim();
      if (!name) {
        return "";
      }
      const body = portableToPlain(spot.calloutBody);
      return `<li><strong>${escapeHtml(name)}</strong>${body ? `: ${escapeHtml(body)}` : ""}</li>`;
    })
    .filter(Boolean)
    .join("");
  return {
    bodyHtml: `<main>
      <h1>${escapeHtml(heading)} ${escapeHtml(subtitle)}</h1>
      ${section?.lede ? `<p>${escapeHtml(section.lede)}</p>` : ""}
      ${checks ? `<ol>${checks}</ol>` : ""}
    </main>`,
    description: cmsText(
      doc?.seoDescription,
      ROOF_INSPECTION_DEFAULT_DESCRIPTION
    ),
    jsonLd: [],
    route: "/roof-inspection",
    title: cmsText(doc?.seoTitle, ROOF_INSPECTION_DEFAULT_TITLE),
  };
};

const articlePage = (post: PostDoc): PageMeta | null => {
  const slug = post.slug?.trim();
  if (!slug) {
    return null;
  }
  const url = `${ORIGIN}/articles/${slug}`;
  const description = truncate(
    post.seoDescription || post.excerpt || post.title || "",
    200
  );
  const bodyText = portableToPlain(post.body);

  const articleSchema: Jsonable = {
    "@context": "https://schema.org",
    "@type": "Article",
    author: { "@type": "Person", name: post.authorName || PERSON.name },
    dateModified: post._updatedAt || post.publishedAt,
    datePublished: post.publishedAt,
    description,
    headline: post.title,
    mainEntityOfPage: { "@id": url, "@type": "WebPage" },
    publisher: {
      "@type": "Organization",
      name: BUSINESS.legalName,
      url: ORIGIN,
    },
    ...(post.image ? { image: [post.image] } : {}),
  };

  const breadcrumb: Jsonable = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", item: `${ORIGIN}/`, name: "home", position: 1 },
      {
        "@type": "ListItem",
        item: `${ORIGIN}/articles`,
        name: "Articles",
        position: 2,
      },
      { "@type": "ListItem", item: url, name: post.title, position: 3 },
    ],
  };

  return {
    bodyHtml: `<main><article>
      <h1>${escapeHtml(post.title ?? "")}</h1>
      ${post.publishedAt ? `<p><time datetime="${escapeAttr(post.publishedAt)}">${escapeHtml(new Date(post.publishedAt).toLocaleDateString("en-US", { day: "numeric", month: "long", year: "numeric" }))}</time></p>` : ""}
      ${bodyText
        .split("\n\n")
        .filter(Boolean)
        .map((p) => `<p>${escapeHtml(p)}</p>`)
        .join("")}
    </article></main>`,
    description,
    jsonLd: [articleSchema, breadcrumb],
    route: `/articles/${slug}`,
    title: `${post.title} | Tandra Peters`,
  };
};

/** Inject route-specific head + body into the built index.html template. */
const renderHtml = (template: string, page: PageMeta): string => {
  const canonical = `${ORIGIN}${page.route === "/" ? "/" : page.route}`;
  const title = escapeHtml(page.title);
  const description = escapeAttr(page.description);

  let html = template;

  // <title>
  html = html.replace(RE_TITLE_TAG, `<title>${title}</title>`);

  // meta description
  html = html.replace(
    RE_META_DESCRIPTION,
    `<meta name="description" content="${description}" />`
  );

  // canonical (template already had %SITE_URL%/ replaced at build by html-site-url)
  html = html.replace(
    RE_LINK_CANONICAL,
    `<link rel="canonical" href="${escapeAttr(canonical)}" />`
  );

  // OG / Twitter title + description + url (keep images as-is)
  html = html
    .replace(RE_OG_TITLE, `<meta property="og:title" content="${title}" />`)
    .replace(
      RE_OG_DESCRIPTION,
      `<meta property="og:description" content="${description}" />`
    )
    .replace(
      RE_OG_URL,
      `<meta property="og:url" content="${escapeAttr(canonical)}" />`
    )
    .replace(
      RE_TWITTER_TITLE,
      `<meta name="twitter:title" content="${title}" />`
    )
    .replace(
      RE_TWITTER_DESCRIPTION,
      `<meta name="twitter:description" content="${description}" />`
    );

  // JSON-LD before </head>
  const jsonLd = page.jsonLd.map(jsonLdTag).join("\n  ");
  html = html.replace("</head>", `  ${jsonLd}\n</head>`);

  // Server-rendered content inside #root (React replaces on load).
  // Wrapped in `hidden` so browsers never paint the unstyled bare HTML while JS
  // is loading, but non-JS parsers (AI/bot crawlers) can still read it in the DOM.
  html = html.replace(
    RE_DIV_ROOT,
    `<div id="root"><div hidden aria-hidden="true">${page.bodyHtml}</div></div>`
  );

  return html;
};

const writeRoute = async (route: string, html: string): Promise<void> => {
  // "/" → dist/index.html ; "/articles" → dist/articles/index.html
  const rel =
    route === "/"
      ? "index.html"
      : `${route.replace(RE_LEADING_SLASH, "")}/index.html`;
  const outPath = path.join(distDir, rel);
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, html, "utf-8");
};

const buildLlmsTxt = (posts: PostDoc[]): string => {
  const lines: string[] = [];
  lines.push(
    `# ${PERSON.name} — ${PERSON.jobTitle}, ${PERSON.worksFor}`,
    "",
    `> ${PERSON.description}`,
    "",
    `- Location: ${BUSINESS.city}, ${BUSINESS.state}`,
    `- Phone: ${BUSINESS.telephone}`,
    `- Email: ${BUSINESS.email}`,
    `- Website: ${ORIGIN}`,
    "",
    "## Services"
  );
  for (const service of SERVICES) {
    lines.push(`- **${service.name}**: ${service.description}`);
  }
  lines.push("", "## Service area");
  for (const area of SERVICE_AREAS) {
    lines.push(`- ${area.city} (${area.county}), ${BUSINESS.state}`);
  }
  lines.push(
    "",
    "## Key pages",
    `- [Home](${ORIGIN}/): Overview of roofing consultation services.`,
    `- [Articles](${ORIGIN}/articles): Roofing guides for Texas homeowners.`,
    `- [Insurance FAQs](${ORIGIN}/insurance-faqs): Roof insurance claim questions answered.`,
    `- [Roof inspection](${ORIGIN}/roof-inspection): What a roof inspection covers.`,
    ""
  );
  if (posts.length > 0) {
    lines.push("## Articles");
    for (const post of posts) {
      const slug = post.slug?.trim();
      if (!(slug && post.title)) {
        continue;
      }
      const desc = truncate(post.seoDescription || post.excerpt || "", 160);
      lines.push(
        `- [${post.title}](${ORIGIN}/articles/${slug})${desc ? `: ${desc}` : ""}`
      );
    }
    lines.push("");
  }
  return lines.join("\n");
};

const main = async (): Promise<void> => {
  const templatePath = path.join(distDir, "index.html");
  let template: string;
  try {
    template = await readFile(templatePath, "utf-8");
  } catch {
    console.error(
      `[prerender] ${templatePath} not found. Run \`vite build\` first.`
    );
    process.exitCode = 1;
    return;
  }

  const { articlesPage, home, insuranceFaqs, posts, roofInspection } =
    await fetchSanity();

  const pages: PageMeta[] = [
    homePage(home),
    articlesIndexPage(posts, articlesPage),
    insuranceFaqsPage(insuranceFaqs),
    roofInspectionPage(roofInspection),
  ];
  for (const post of posts) {
    const page = articlePage(post);
    if (page) {
      pages.push(page);
    }
  }

  let count = 0;
  for (const page of pages) {
    await writeRoute(page.route, renderHtml(template, page));
    count += 1;
  }

  await writeFile(path.join(distDir, "llms.txt"), buildLlmsTxt(posts), "utf-8");

  console.log(
    `[prerender] Wrote ${count} static route(s) and llms.txt for origin ${ORIGIN}.`
  );
};

main();
