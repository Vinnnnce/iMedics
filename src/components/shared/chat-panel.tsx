"use client";

import { preparePhoto } from "@/lib/prepare-photo";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, CheckCheck, Image as ImageIcon, Reply, Send, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { dayLabel, mergeMessages, timeLabel } from "@/lib/chat-view";
import { initials } from "@/lib/format";
import { apiClient } from "@/lib/api-client";

interface Conversation {
  id: string;
  with: string;
  patientId: string;
  doctorId: string;
  unread: number;
  lastMessage: { body: string; type: string; createdAt: string } | null;
}

interface Message {
  id: string;
  mine: boolean;
  body: string;
  type: string;
  attachmentKey: string | null;
  createdAt: string;
  readAt?: string | null;
  replyTo?: { body: string; mine: boolean } | null;
}

export interface ChatContact {
  /** The other person's patient / doctor id (what the server needs to open a conversation). */
  id: string;
  name: string;
}

interface Props {
  /** People the signed-in user is allowed to start a conversation with. */
  contacts: ChatContact[];
  /** Which id the server expects when starting a conversation. */
  startKey: "patientId" | "doctorId";
  layout?: "split" | "stacked";
}

const POLL_MS = 5000;

const IMAGE_MIME_TYPES = ["image/png", "image/jpeg", "image/webp"];
const IMAGE_MAX_BYTES = 15 * 1024 * 1024;

/** A photo attached to a message. The signed URL is short-lived, so it is
 * fetched on demand and can be re-fetched if it expires while reading. */
function ImageMessage({ conversationId, messageId }: { conversationId: string; messageId: string }) {
  const [attempt, setAttempt] = useState(0);
  // The key ties the loaded URL (or failure) to the exact fetch it came from, so
  // switching messages or retrying resets the state without effects writing to
  // state synchronously.
  const key = `${conversationId}:${messageId}:${attempt}`;
  const [loaded, setLoaded] = useState<{ key: string; url: string; failed: boolean } | null>(null);
  const current = loaded?.key === key ? loaded : null;

  useEffect(() => {
    let cancelled = false;
    apiClient
      .get<{ url: string }>(`/conversations/${conversationId}/messages/${messageId}/attachment`)
      .then((data) => {
        if (!cancelled) setLoaded({ key, url: data.url, failed: false });
      })
      .catch(() => {
        if (!cancelled) setLoaded({ key, url: "", failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [conversationId, messageId, attempt, key]);

  if (current?.failed) {
    return (
      <button onClick={() => setAttempt((n) => n + 1)} className="text-xs text-muted-foreground underline">
        Image unavailable — tap to retry
      </button>
    );
  }

  if (!current?.url) {
    return <div className="h-32 w-32 animate-pulse rounded-lg bg-muted/70" aria-label="Loading image" />;
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- presigned S3 URL, not a static asset
    <img
      src={current.url}
      alt="Photo shared in this conversation"
      className="max-h-64 max-w-full rounded-lg object-cover"
      loading="lazy"
      onError={() => setLoaded({ key, url: "", failed: true })}
    />
  );
}

/** Text chat between a doctor and a patient in their care. Polls for new messages. */
export function ChatPanel({ contacts, startKey, layout = "split" }: Props) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [image, setImage] = useState<{ file: File; preview: string } | null>(null);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [search, setSearch] = useState("");
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Mirrors activeId so an in-flight send can detect that the user switched
  // conversations while the upload was running.
  const activeIdRef = useRef<string | null>(null);

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  // Release the object URL when a preview is replaced or cleared.
  useEffect(() => {
    return () => {
      if (image) URL.revokeObjectURL(image.preview);
    };
  }, [image]);

  const fetchConversations = useCallback(() => apiClient.get<{ conversations: Conversation[] }>("/conversations"), []);

  // Refresh after an action (called from event handlers).
  const loadConversations = useCallback(async () => {
    try {
      const data = await fetchConversations();
      setConversations(data.conversations);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load conversations");
    }
  }, [fetchConversations]);

  // Poll for conversation changes; state is only set from promise callbacks.
  useEffect(() => {
    let cancelled = false;
    const tick = () =>
      fetchConversations()
        .then((data) => {
          if (!cancelled) setConversations(data.conversations);
        })
        .catch((e) => {
          if (!cancelled) setError(e instanceof Error ? e.message : "Could not load conversations");
        });
    tick();
    const timer = setInterval(tick, 15000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [fetchConversations]);

  // Load the open conversation and keep refreshing it, so new messages and read receipts both appear.
  useEffect(() => {
    if (!activeId) return;
    let cancelled = false;

    const load = async () => {
      try {
        // shortcut: refetches the latest 50 each poll; move to push updates if chat traffic grows.
        const data = await apiClient.get<{ messages: Message[] }>(`/conversations/${activeId}/messages`);
        if (!cancelled) setMessages((current) => mergeMessages(current, data.messages));
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Could not load messages");
      }
    };

    load();
    const timer = setInterval(load, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [activeId]);

  // Scroll the thread (not the page) only when a new message arrives.
  const lastId = messages.at(-1)?.id;
  useEffect(() => {
    const thread = threadRef.current;
    if (thread) thread.scrollTop = thread.scrollHeight;
  }, [lastId]);

  const selectConversation = (id: string | null) => {
    setMessages([]);
    setReplyTo(null);
    setInput("");
    setImage(null);
    setActiveId(id);
  };

  const open = async (contact: ChatContact) => {
    setError("");
    try {
      const { id } = await apiClient.post<{ id: string }>("/conversations", { [startKey]: contact.id });
      await loadConversations();
      selectConversation(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start the conversation");
    }
  };

  const pickImage = async (picked: File | undefined) => {
    if (!picked) return;
    const file = await preparePhoto(picked);
    if (!IMAGE_MIME_TYPES.includes(file.type)) {
      setError("Only PNG, JPEG or WebP images can be sent");
      return;
    }
    if (file.size > IMAGE_MAX_BYTES) {
      setError("Images must be 15 MB or smaller");
      return;
    }
    setError("");
    setImage({ file, preview: URL.createObjectURL(file) });
  };

  const clearImage = () => {
    setImage((current) => {
      if (current) URL.revokeObjectURL(current.preview);
      return null;
    });
  };

  const appendMessage = (message: Message) => {
    setMessages((current) => (current.some((m) => m.id === message.id) ? current : [...current, message]));
  };

  const send = async () => {
    const body = input.trim();
    const conversationId = activeId;
    // Capture the conversation the message belongs to so an async send cannot
    // land in a thread the user has already switched away from.
    if (!conversationId || sending || (!body && !image)) return;
    setSending(true);
    setError("");
    try {
      let sent: Message | null = null;
      if (image) {
        const upload = await apiClient.post<{ key: string; uploadUrl: string }>(
          `/conversations/${conversationId}/messages/upload`,
          { mimeType: image.file.type, sizeBytes: image.file.size },
        );
        const put = await fetch(upload.uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": image.file.type },
          body: image.file,
        });
        if (!put.ok) throw new Error("Could not upload the image");
        const data = await apiClient.post<{ message: Message }>(`/conversations/${conversationId}/messages`, {
          body,
          replyToId: replyTo?.id,
          image: { key: upload.key, fileName: image.file.name, mimeType: image.file.type },
        });
        sent = data.message;
      } else {
        const data = await apiClient.post<{ message: Message }>(`/conversations/${conversationId}/messages`, { body, replyToId: replyTo?.id });
        sent = data.message;
      }
      // Only touch the thread and the draft if the user is still on the same
      // conversation; otherwise the reply stays for the polling refresh.
      if (sent && activeIdRef.current === conversationId) {
        appendMessage(sent);
        setInput("");
        setReplyTo(null);
        clearImage();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send the message");
    } finally {
      setSending(false);
    }
  };

  const active = conversations.find((c) => c.id === activeId);
  const matches = (name: string) => name.toLowerCase().includes(search.trim().toLowerCase());
  const startable = contacts.filter((c) => !conversations.some((conv) => (startKey === "patientId" ? conv.patientId : conv.doctorId) === c.id));
  const split = layout === "split";

  return (
    <div className={`grid gap-4 ${split ? "md:grid-cols-[280px_minmax(0,1fr)]" : "grid-cols-1"}`}>
      {/* On a phone only the list or the thread shows, like other messengers. */}
      <div className={`min-w-0 space-y-2 ${active ? (split ? "hidden md:block" : "hidden") : ""}`}>
        <Input type="search" aria-label="Search conversations" placeholder="Search by name" value={search} onChange={(e) => setSearch(e.target.value)} />
        {conversations.filter((c) => matches(c.with)).map((c) => (
          <button
            key={c.id}
            type="button"
            aria-current={c.id === activeId}
            onClick={() => selectConversation(c.id)}
            className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left text-sm transition-colors hover:bg-muted/50 ${c.id === activeId ? "border-foreground bg-muted/50" : "border-border"}`}
          >
            <Initials name={c.with} />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className="truncate font-medium">{c.with}</span>
                {c.lastMessage && <span className="shrink-0 text-[11px] text-muted-foreground">{dayLabel(c.lastMessage.createdAt) === "Today" ? timeLabel(c.lastMessage.createdAt) : dayLabel(c.lastMessage.createdAt)}</span>}
              </span>
              <span className="flex items-center justify-between gap-2">
                <span className={`truncate text-xs ${c.unread > 0 ? "font-semibold" : "text-muted-foreground"}`}>{c.lastMessage?.body ?? "No messages yet"}</span>
                {c.unread > 0 && <Badge className="shrink-0 rounded-full">{c.unread}</Badge>}
              </span>
            </span>
          </button>
        ))}
        {startable.some((c) => matches(c.name)) && <p className="pt-2 text-xs font-semibold text-muted-foreground">Start a conversation</p>}
        {startable.filter((c) => matches(c.name)).map((c) => (
          <Button key={c.id} variant="outline" className="min-h-11 w-full justify-start gap-3 rounded-xl" onClick={() => open(c)}>
            <Initials name={c.name} />
            <span className="truncate">{c.name}</span>
          </Button>
        ))}
        {conversations.length === 0 && startable.length === 0 && (
          <p className="text-sm text-muted-foreground">No conversations yet. You can message people once they are in your care.</p>
        )}
      </div>

      <Card className={`beeline-card min-w-0 ${active ? "" : split ? "hidden md:block" : ""}`}>
        <CardContent className="flex h-[70dvh] max-h-[40rem] min-h-[24rem] flex-col p-3 sm:p-4">
          {!active ? (
            <p className="m-auto text-sm text-muted-foreground">Select a conversation</p>
          ) : (
            <>
              <div className="flex items-center gap-2 border-b border-border pb-2">
                <Button variant="ghost" size="icon" className={`size-11 shrink-0 ${split ? "md:hidden" : ""}`} aria-label="Back to conversations" onClick={() => selectConversation(null)}>
                  <ArrowLeft className="size-4" />
                </Button>
                <Initials name={active.with} />
                <p className="truncate text-sm font-semibold">{active.with}</p>
              </div>

              <div ref={threadRef} role="log" aria-label={`Messages with ${active.with}`} className="flex-1 space-y-2 overflow-y-auto py-3">
                {messages.map((m, i) => (
                  <Fragment key={m.id}>
                    {(i === 0 || dayLabel(messages[i - 1].createdAt) !== dayLabel(m.createdAt)) && (
                      <p className="py-1 text-center text-[11px] font-medium text-muted-foreground">{dayLabel(m.createdAt)}</p>
                    )}
                    <div className={`flex items-center gap-1 ${m.mine ? "flex-row-reverse" : ""}`}>
                      <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${m.mine ? "rounded-br-sm bg-foreground text-background" : "rounded-bl-sm bg-muted"}`}>
                        {m.replyTo && (
                          <p className="mb-1 line-clamp-2 border-l-2 border-current pl-2 text-xs opacity-75">
                            {m.replyTo.mine ? "You: " : ""}
                            {m.replyTo.body}
                          </p>
                        )}
                        {m.type === "IMAGE" && m.attachmentKey && (
                          <div className="mb-1">
                            <ImageMessage conversationId={active.id} messageId={m.id} />
                          </div>
                        )}
                        {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
                        <p className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${m.mine ? "text-background/70" : "text-muted-foreground"}`}>
                          {timeLabel(m.createdAt)}
                          {m.mine &&
                            (m.readAt ? <CheckCheck className="size-3.5" role="img" aria-label="Read" /> : <Check className="size-3.5" role="img" aria-label="Sent" />)}
                        </p>
                      </div>
                      <button type="button" aria-label="Reply to this message" onClick={() => setReplyTo(m)} className="shrink-0 rounded-full p-2 text-muted-foreground hover:bg-muted hover:text-foreground">
                        <Reply className="size-4" />
                      </button>
                    </div>
                  </Fragment>
                ))}
              </div>

              {replyTo && <Strip label="Remove reply" onRemove={() => setReplyTo(null)}>Replying to: {replyTo.body || "Photo"}</Strip>}
              {image && (
                <Strip label="Remove image" onRemove={clearImage}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- local object URL preview */}
                  <img src={image.preview} alt="Selected image preview" className="mr-2 inline h-12 w-12 rounded-lg object-cover" />
                  {image.file.name}
                </Strip>
              )}
              <div className="flex items-end gap-2 border-t border-border pt-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    pickImage(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <Button variant="outline" size="icon" className="size-11 shrink-0 rounded-full" aria-label="Send an image" title="Send an image" onClick={() => fileInputRef.current?.click()}>
                  <ImageIcon className="size-4" />
                </Button>
                <Textarea
                  value={input}
                  rows={1}
                  maxLength={4000}
                  aria-label="Message"
                  placeholder="Type a message…"
                  className="field-sizing-content max-h-32 min-h-11 resize-none rounded-2xl"
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                    e.preventDefault();
                    send();
                  }}
                />
                <Button size="icon" className="size-11 shrink-0 rounded-full bg-foreground text-background" aria-label="Send message" disabled={sending || (!input.trim() && !image)} onClick={send}>
                  <Send className="size-4" />
                </Button>
              </div>
            </>
          )}
          {error && <p role="alert" className="pt-2 text-xs text-destructive">{error}</p>}
        </CardContent>
      </Card>
    </div>
  );
}

function Initials({ name }: { name: string }) {
  return (
    <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-foreground/10 text-xs font-bold">
      {initials(name)}
    </span>
  );
}

/** A removable note above the composer (reply target or picked photo). */
function Strip({ children, label, onRemove }: { children: React.ReactNode; label: string; onRemove: () => void }) {
  return (
    <div className="mb-2 flex items-center gap-2 rounded-lg border border-border p-2">
      <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{children}</p>
      <button type="button" onClick={onRemove} aria-label={label} className="shrink-0 rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground">
        <X className="size-4" />
      </button>
    </div>
  );
}
