import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { CONTENT_ENABLED, bodyParagraphs } from "@/lib/content";
import { ContentComingSoon } from "@/components/public/content-coming-soon";

export const revalidate = 300;

const getArticle = (slug: string) =>
  prisma.newsArticle.findFirst({ where: { slug, status: "PUBLISHED" } });

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  if (!CONTENT_ENABLED) return { title: "News", robots: { index: false } };
  const article = await getArticle((await params).slug);
  return article ? { title: article.title, description: article.summary ?? undefined } : { title: "News" };
}

export default async function NewsArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  if (!CONTENT_ENABLED) return <ContentComingSoon kind="news" />;
  const article = await getArticle((await params).slug);
  if (!article) notFound();

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:py-12 lg:px-8">
      <article className="mx-auto max-w-4xl">
        <Link href="/news" className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
          <ArrowLeft aria-hidden="true" className="h-4 w-4" /> All news
        </Link>
        <header className="mb-8 mt-6 border-b border-border pb-7">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Medic1905 news</p>
          <h1 className="mt-3 text-3xl font-extrabold leading-tight tracking-tight text-balance sm:text-5xl">{article.title}</h1>
          <p className="mt-4 text-sm text-muted-foreground">
            {[article.authorName, article.publishedAt?.toLocaleDateString("en-US", { dateStyle: "long" })].filter(Boolean).join(" · ")}
          </p>
        </header>
        {article.coverImageUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- admin-provided remote image
          <img src={article.coverImageUrl} alt="" decoding="async" className="mb-8 aspect-[16/9] w-full rounded-3xl bg-muted object-cover" />
        )}
        <div className="mx-auto max-w-3xl space-y-5 text-base leading-8 text-foreground/90 sm:text-lg">
          {bodyParagraphs(article.body).map((paragraph, i) => (
            <p key={i} className="whitespace-pre-line">{paragraph}</p>
          ))}
        </div>
      </article>
    </main>
  );
}
