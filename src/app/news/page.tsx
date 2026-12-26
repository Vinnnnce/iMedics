import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Newspaper } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { CONTENT_ENABLED } from "@/lib/content";
import { ContentComingSoon } from "@/components/public/content-coming-soon";

export const metadata: Metadata = { title: "News", robots: CONTENT_ENABLED ? undefined : { index: false } };
export const revalidate = 300;

export default async function NewsPage() {
  if (!CONTENT_ENABLED) return <ContentComingSoon kind="news" />;

  const articles = await prisma.newsArticle.findMany({
    where: { status: "PUBLISHED" },
    orderBy: { publishedAt: "desc" },
    take: 30,
    select: { id: true, slug: true, title: true, summary: true, coverImageUrl: true, authorName: true, publishedAt: true },
  });

  return (
    <main className="mx-auto w-full max-w-7xl space-y-8 px-4 py-10 sm:py-14 lg:px-8">
      <header className="max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">From Medic1905</p>
        <h1 className="mt-3 text-4xl font-extrabold tracking-tight sm:text-5xl">News</h1>
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground">Updates and stories from across the Medic1905 healthcare community.</p>
      </header>
      {articles.length === 0 && (
        <div className="flex min-h-56 flex-col items-center justify-center rounded-3xl border border-dashed border-border bg-muted/20 px-6 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-accent" aria-hidden="true"><Newspaper className="h-5 w-5" /></span>
          <p className="mt-4 font-semibold">No articles have been published yet.</p>
          <p className="mt-1 text-sm text-muted-foreground">Check back for future updates.</p>
        </div>
      )}
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {articles.map((a) => (
          <li key={a.id} className="h-full">
            <Link href={`/news/${a.slug}`} className="group flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-card transition-all hover:-translate-y-0.5 hover:border-foreground/30 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              {a.coverImageUrl && (
                // eslint-disable-next-line @next/next/no-img-element -- admin-provided remote image
                <img src={a.coverImageUrl} alt="" loading="lazy" decoding="async" className="aspect-[16/10] w-full bg-muted object-cover" />
              )}
              <div className="flex flex-1 flex-col p-5">
                <h2 className="text-lg font-semibold leading-snug tracking-tight group-hover:underline group-hover:underline-offset-4">{a.title}</h2>
                {a.summary && <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-muted-foreground">{a.summary}</p>}
                <p className="mt-auto flex flex-wrap items-center gap-x-2 pt-5 text-xs text-muted-foreground">
                  {[a.authorName, a.publishedAt?.toLocaleDateString("en-US", { dateStyle: "medium" })].filter(Boolean).join(" · ")}
                  <ArrowRight aria-hidden="true" className="ml-auto h-4 w-4 transition-transform group-hover:translate-x-1" />
                </p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
