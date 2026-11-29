// A root page is skipped: its empty slug would emit a file called `.md`.
import { docsMarkdown } from "@utils/docsMarkdown";
import { docHref } from "@utils/docsNav";
import { isGuideRequestAuthorized } from "@utils/guideAuth";
import { extractGuideTeaser } from "@utils/guideTeaser";
import type { APIRoute } from "astro";
import { getCollection, type CollectionEntry } from "astro:content";

export const prerender = false;

export const GET: APIRoute = async ({ params, request, cookies, site }) => {
  const rawSlug = (params.slug ?? "").replace(/^\/+|\/+$/g, "");
  const docs = await getCollection("docs");
  const doc = docs.find(
    (entry: CollectionEntry<"docs">) => entry.id.replace(/\/?index$/, "") === rawSlug
  );

  if (!doc) {
    return new Response("Panduan tidak ditemukan.", { status: 404 });
  }

  const url = site ? new URL(docHref(doc.id), site).href : undefined;
  const isUnlocked = isGuideRequestAuthorized(request, cookies);

  const body = isUnlocked
    ? (doc.body ?? "")
    : [
        extractGuideTeaser(doc.body) || doc.data.description || "",
        "",
        "---",
        "",
        "## Konten Panduan Terkunci (Khusus Member www.penyadap.com)",
        "",
        "Lanjutkan membaca panduan lengkap dengan berlangganan dan memasukkan PIN akses pada halaman web:",
        url ? `- Buka halaman panduan: ${url}` : "",
        "- Berlangganan via WhatsApp: https://wa.me/6285111426625",
      ]
        .filter(Boolean)
        .join("\n");

  const markdown = docsMarkdown({
    title: doc.data.title,
    description: doc.data.description,
    body,
    url,
  });

  return new Response(markdown, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store, private",
      vary: "Cookie, X-Guide-Token, Authorization",
    },
  });
};
