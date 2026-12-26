import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Headphones } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { CONTENT_ENABLED, bodyParagraphs } from "@/lib/content";
import { ContentComingSoon } from "@/components/public/content-coming-soon";

export const revalidate = 300;

const getEpisode = (slug: string) =>
  prisma.podcastEpisode.findFirst({ where: { slug, status: "PUBLISHED" } });

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  if (!CONTENT_ENABLED) return { title: "Podcasts", robots: { index: false } };
  const episode = await getEpisode((await params).slug);
  return episode ? { title: episode.title, description: episode.description.slice(0, 160) } : { title: "Podcasts" };
}

export default async function PodcastEpisodePage({ params }: { params: Promise<{ slug: string }> }) {
  if (!CONTENT_ENABLED) return <ContentComingSoon kind="podcasts" />;
  const episode = await getEpisode((await params).slug);
  if (!episode) notFound();

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:py-12 lg:px-8">
      <article className="mx-auto max-w-4xl">
        <Link href="/podcasts" className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
          <ArrowLeft aria-hidden="true" className="h-4 w-4" /> All episodes
        </Link>
        <header className="mb-8 mt-6 border-b border-border pb-7">
          <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            <Headphones aria-hidden="true" className="h-4 w-4" /> Medic1905 podcasts
          </p>
          <h1 className="mt-3 text-3xl font-extrabold leading-tight tracking-tight text-balance sm:text-5xl">{episode.title}</h1>
          <p className="mt-4 text-sm text-muted-foreground">
            {[episode.episodeNumber ? `Episode ${episode.episodeNumber}` : null, episode.publishedAt?.toLocaleDateString("en-US", { dateStyle: "long" })].filter(Boolean).join(" · ")}
          </p>
        </header>
        {episode.coverImageUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- admin-provided remote image
          <img src={episode.coverImageUrl} alt="" decoding="async" className="mb-6 aspect-[16/9] w-full rounded-3xl bg-muted object-cover" />
        )}
        {episode.audioUrl && (
          <div className="mb-8 rounded-2xl border border-border bg-card p-4 sm:p-5">
            <p className="mb-3 text-sm font-semibold">Listen to this episode</p>
            <audio controls preload="none" src={episode.audioUrl} className="w-full">
              Your browser does not support audio playback.
            </audio>
          </div>
        )}
        <div className="mx-auto max-w-3xl space-y-5 text-base leading-8 text-foreground/90 sm:text-lg">
          {bodyParagraphs(episode.description).map((paragraph, i) => (
            <p key={i} className="whitespace-pre-line">{paragraph}</p>
          ))}
        </div>
      </article>
    </main>
  );
}
