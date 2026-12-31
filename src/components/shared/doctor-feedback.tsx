"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Heart, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";

export function LikeButton({ doctorId, initialLiked, initialCount }: { doctorId: string; initialLiked: boolean; initialCount: number }) {
  const [liked, setLiked] = useState(initialLiked);
  const [count, setCount] = useState(initialCount);
  const [pending, startTransition] = useTransition();

  const toggle = () =>
    startTransition(async () => {
      try {
        const data = liked
          ? await apiClient.delete<{ liked: boolean; likeCount: number }>(`/doctors/${doctorId}/like`)
          : await apiClient.post<{ liked: boolean; likeCount: number }>(`/doctors/${doctorId}/like`);
        setLiked(data.liked);
        setCount(data.likeCount);
      } catch {
        // Likes are best-effort; leave the button as it was.
      }
    });

  return (
    <Button variant="outline" size="sm" className="rounded-lg" disabled={pending} onClick={toggle}>
      <Heart className={`mr-1 h-4 w-4 ${liked ? "fill-current" : ""}`} /> {count}
    </Button>
  );
}

export function ReviewForm({ doctorId, title = "Rate this doctor" }: { doctorId: string; title?: string }) {
  const router = useRouter();
  const id = useId();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  const submit = () =>
    startTransition(async () => {
      setError("");
      try {
        await apiClient.post(`/doctors/${doctorId}/reviews`, { rating, comment: comment || undefined });
        setComment("");
        setSaved(true);
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not save your review");
      }
    });

  return (
    <Card className="beeline-card">
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <fieldset className="flex gap-1">
          <legend className="sr-only">Your rating out of 5</legend>
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="flex size-11 cursor-pointer items-center justify-center rounded-lg has-focus-visible:outline-2 has-focus-visible:outline-ring">
              <input type="radio" name={`${id}-rating`} value={n} checked={rating === n} onChange={() => { setRating(n); setSaved(false); }} className="sr-only" />
              <Star aria-hidden="true" className={`size-7 ${n <= rating ? "fill-current" : "text-muted-foreground"}`} />
              <span className="sr-only">{n} star{n > 1 ? "s" : ""}</span>
            </label>
          ))}
        </fieldset>
        <Textarea aria-label="Comment (optional)" maxLength={1000} placeholder="Share your experience (optional)" value={comment} onChange={(e) => setComment(e.target.value)} />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <p role="status" className="text-sm text-success empty:hidden">{saved ? "Thank you. Your review was saved." : ""}</p>
        <Button size="touch" disabled={pending || rating === 0} onClick={submit}>
          {pending ? "Saving…" : "Submit review"}
        </Button>
      </CardContent>
    </Card>
  );
}
