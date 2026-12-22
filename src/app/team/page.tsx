import type { Metadata } from "next";
import Image from "next/image";
import { getPublicSection } from "@/lib/cms/store";
import { parseTeamMembers, type TeamMember } from "@/lib/cms/team";

export const metadata: Metadata = {
  title: "Medic1905 Team",
  description: "Meet the people behind Medic1905.",
  alternates: { canonical: "/team" },
};

export default async function TeamPage() {
  const section = await getPublicSection("team", "members");
  let members: TeamMember[] = [];
  let unavailable = false;
  if (section) {
    try {
      members = parseTeamMembers(section.content.members);
    } catch (error) {
      console.error("Unable to load public team profiles", error);
      unavailable = true;
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-12">
      <header className="space-y-3">
        <h1 className="text-3xl font-bold">{section?.content.heading || "Medic1905 Team"}</h1>
        <p className="text-muted-foreground">{section?.content.description || "Meet the people behind Medic1905."}</p>
      </header>
      {unavailable ? (
        <p role="alert" className="text-sm text-muted-foreground">Team profiles are temporarily unavailable.</p>
      ) : members.length === 0 ? (
        <p className="text-sm text-muted-foreground">Team profiles will be available soon.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {members.map((member, index) => (
            <article key={`${member.name}-${index}`} className="rounded-2xl border bg-card p-5">
              {member.photoUrl && <Image src={member.photoUrl} alt={member.name} width={160} height={160} unoptimized className="mb-4 size-32 rounded-xl object-cover" />}
              <h2 className="font-semibold">{member.name}</h2>
              {member.role && <p className="mt-1 text-sm text-muted-foreground">{member.role}</p>}
              {member.biography && <p className="mt-3 whitespace-pre-wrap text-sm">{member.biography}</p>}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
