"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useAsync } from "@/shared/hooks/use-async";
import { listChats, listUsers, markChatsSeen, sendChat } from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
import type { ChatMessage, User } from "@/shared/types";
import { ROLE_SHORT_LABELS } from "@/shared/constants";
import { displayName, relativeTime, timeLabel } from "@/shared/lib/format";
import { PageHeader } from "@/shared/ui/page-header";
import { Card, CardContent } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Avatar } from "@/shared/ui/avatar";
import { Field, Input, Select, Textarea } from "@/shared/ui/input";
import { Modal } from "@/shared/ui/modal";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { EmptyState } from "@/shared/ui/empty-state";
import {
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
} from "@/shared/ui/icons";

interface MessagesData {
  messages: ChatMessage[];
  users: User[];
}

interface Conversation {
  user: User;
  messages: ChatMessage[];
  last: ChatMessage;
  unread: number;
}

export function MessagesView() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState("");
  const [composeText, setComposeText] = useState("");
  const [composeSending, setComposeSending] = useState(false);
  const [composeError, setComposeError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const markingSeenRef = useRef<string | null>(null);
  const pollingRef = useRef(false);

  const { data, setData, loading, error, refetch } = useAsync<MessagesData>(async () => {
    if (!user) return { messages: [], users: [] };
    const [allMessages, users] = await Promise.all([listChats({ user_id: user.id }), listUsers()]);
    return {
      messages: allMessages.filter(
        (message) => message.from_id === user.id || message.to_id === user.id,
      ),
      users,
    };
  }, [user?.id]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const withId = Number(params.get("with"));
    if (Number.isFinite(withId) && withId > 0) setSelectedId(withId);
  }, []);

  /**
   * Background refresh for near-real-time chat. It updates the loaded data in
   * place so the page does not flash a loading state on every poll.
   */
  const loadLatest = useCallback(async () => {
    if (!user || pollingRef.current) return;
    pollingRef.current = true;
    try {
      const allMessages = await listChats({ user_id: user.id });
      setData((current) => {
        if (!current) return current;
        // Never resurrect an unread badge for a message already read here.
        const seenIds = new Set(
          current.messages.filter((message) => message.seen).map((message) => message.id),
        );
        return {
          ...current,
          messages: allMessages
            .filter((message) => message.from_id === user.id || message.to_id === user.id)
            .map((message) =>
              seenIds.has(message.id) ? { ...message, seen: true } : message,
            ),
        };
      });
    } catch {
      // Keep the last good conversation list when a background refresh fails.
    } finally {
      pollingRef.current = false;
    }
  }, [user, setData]);

  const conversations = useMemo<Conversation[]>(() => {
    if (!user || !data) return [];
    const map = new Map<number, Conversation>();
    const sorted = [...data.messages].sort((a, b) =>
      (a.time_stamp ?? "").localeCompare(b.time_stamp ?? ""),
    );

    for (const message of sorted) {
      const otherId = message.from_id === user.id ? message.to_id : message.from_id;
      const other = message.from_id === user.id ? message.receiver : message.sender;
      const known = data.users.find((item) => item.id === otherId);
      const counterpart = other ?? known;
      if (!counterpart) continue;

      const current = map.get(otherId) ?? {
        user: counterpart,
        messages: [],
        last: message,
        unread: 0,
      };
      current.messages.push(message);
      current.last = message;
      if (message.to_id === user.id && !message.seen) current.unread += 1;
      map.set(otherId, current);
    }

    return [...map.values()].sort((a, b) =>
      (b.last.time_stamp ?? "").localeCompare(a.last.time_stamp ?? ""),
    );
  }, [data, user]);

  const contacts = useMemo(() => {
    if (!user || !data) return [];
    return data.users
      .filter((item) => item.id !== user.id)
      .filter((item) => {
        if (user.role === "admin") return true;
        if (item.role === "admin") return true;
        if (user.role === "business_owner") {
          return item.role === "manager" || item.role === "business_owner";
        }
        return user.role === "buyer" ? item.role === "manager" : item.role === "buyer";
      })
      .sort((a, b) => displayName(a).localeCompare(displayName(b)));
  }, [data, user]);

  const filteredConversations = conversations.filter((conversation) => {
    const query = search.trim().toLowerCase();
    if (!query) return true;
    return (
      displayName(conversation.user).toLowerCase().includes(query) ||
      (conversation.last.messages ?? "").toLowerCase().includes(query)
    );
  });

  const active =
    conversations.find((conversation) => conversation.user.id === selectedId) ??
    (selectedId ? buildPlaceholder(selectedId, data?.users ?? []) : null);

  useEffect(() => {
    if (selectedId || conversations.length === 0) return;
    setSelectedId(conversations[0].user.id);
  }, [conversations, selectedId]);

  useEffect(() => {
    if (!user || !selectedId || !data) return;
    const unreadIds = data.messages
      .filter(
        (message) =>
          message.from_id === selectedId && message.to_id === user.id && !message.seen,
      )
      .map((message) => message.id);
    if (unreadIds.length === 0) return;

    // Clear the badge immediately instead of waiting for the next fetch.
    setData((current) =>
      current
        ? {
            ...current,
            messages: current.messages.map((message) =>
              unreadIds.includes(message.id) ? { ...message, seen: true } : message,
            ),
          }
        : current,
    );

    const key = `${selectedId}:${user.id}:${unreadIds.join(",")}`;
    if (markingSeenRef.current === key) return;
    markingSeenRef.current = key;
    void markChatsSeen(selectedId, user.id)
      .then(() => refetch())
      .catch(() => refetch())
      .finally(() => {
        if (markingSeenRef.current === key) markingSeenRef.current = null;
      });
  }, [data, selectedId, user, setData, refetch]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [active?.messages.length, selectedId]);

  useEffect(() => {
    if (!user) return;
    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") void loadLatest();
    };
    const interval = window.setInterval(refreshIfVisible, 4000);
    document.addEventListener("visibilitychange", refreshIfVisible);
    window.addEventListener("focus", refreshIfVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshIfVisible);
      window.removeEventListener("focus", refreshIfVisible);
    };
  }, [user, loadLatest]);

  async function handleSend() {
    if (!user || !selectedId || !draft.trim()) return;
    setSending(true);
    try {
      await sendChat({
        from_id: user.id,
        to_id: selectedId,
        messages: draft.trim(),
        seen: false,
        status: "delivered",
      });
      setDraft("");
      refetch();
    } catch (reason: unknown) {
      toast({ title: "Could not send message", description: getErrorMessage(reason), variant: "error" });
    } finally {
      setSending(false);
    }
  }

  async function handleCompose() {
    if (!user || !composeTo || !composeText.trim()) {
      setComposeError("Choose a recipient and write a message.");
      return;
    }
    setComposeSending(true);
    setComposeError(null);
    try {
      await sendChat({
        from_id: user.id,
        to_id: Number(composeTo),
        messages: composeText.trim(),
        seen: false,
        status: "delivered",
      });
      setSelectedId(Number(composeTo));
      setComposeOpen(false);
      setComposeTo("");
      setComposeText("");
      refetch();
      toast({ title: "Message sent", variant: "success" });
    } catch (reason: unknown) {
      setComposeError(getErrorMessage(reason));
    } finally {
      setComposeSending(false);
    }
  }

  if (!user) return null;

  if (loading && !data) {
    return <PageLoading label="Loading messages…" />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Counterparty chat"
        title="Messages"
        description="Coordinate delivery, inspections, and payment details with buyers and managers. New messages load automatically while this page is open."
        actions={
          <>
            <Badge tone="emerald" dot>
              Live
            </Badge>
            <Button variant="outline" size="sm" onClick={refetch}>
              <RefreshCw size={14} /> Refresh
            </Button>
            <Button size="sm" onClick={() => setComposeOpen(true)}>
              <Plus size={14} /> New message
            </Button>
          </>
        }
      />

      {error ? (
        <Alert tone="error" title="Could not load messages">
          {error}
        </Alert>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
        <Card className="flex max-h-[70vh] flex-col overflow-hidden">
          <CardContent className="border-b border-stone-100 p-4">
            <div className="relative">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search conversations"
                className="pl-9"
              />
            </div>
          </CardContent>
          <div className="flex-1 overflow-y-auto">
            {filteredConversations.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  icon={<MessageCircle size={22} />}
                  title="No conversations yet"
                  description="Start a message with a buyer or manager."
                  action={
                    <Button size="sm" onClick={() => setComposeOpen(true)}>
                      <Plus size={14} /> New message
                    </Button>
                  }
                />
              </div>
            ) : (
              filteredConversations.map((conversation) => {
                const isActive = conversation.user.id === selectedId;
                return (
                  <button
                    key={conversation.user.id}
                    type="button"
                    onClick={() => setSelectedId(conversation.user.id)}
                    className={`flex w-full items-start gap-3 border-b border-stone-100 px-4 py-3 text-left transition ${
                      isActive ? "bg-brand-50" : "hover:bg-stone-50"
                    }`}
                  >
                    <Avatar
                      first={conversation.user.first_name}
                      last={conversation.user.last_name}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-semibold text-stone-900">
                          {displayName(conversation.user)}
                        </p>
                        <span className="shrink-0 text-[10px] text-stone-400">
                          {relativeTime(conversation.last.time_stamp)}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-stone-500">
                        {conversation.last.from_id === user.id ? "You: " : ""}
                        {conversation.last.messages}
                      </p>
                    </div>
                    {conversation.unread > 0 ? (
                      <span className="mt-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-700 px-1.5 text-[10px] font-bold text-white">
                        {conversation.unread}
                      </span>
                    ) : null}
                  </button>
                );
              })
            )}
          </div>
        </Card>

        <Card className="flex max-h-[70vh] min-h-[520px] flex-col overflow-hidden">
          {active ? (
            <>
              <div className="flex items-center gap-3 border-b border-stone-100 px-4 py-3">
                <Avatar first={active.user.first_name} last={active.user.last_name} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-stone-900">
                    {displayName(active.user)}
                  </p>
                  <p className="text-[11px] text-stone-500">
                    {ROLE_SHORT_LABELS[active.user.role]}
                    {active.user.verification === "verified" ? " · verified" : ""}
                  </p>
                </div>
                {active.user.verification === "verified" ? (
                  <Badge tone="emerald" dot>
                    <ShieldCheck size={11} /> Verified
                  </Badge>
                ) : null}
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto bg-stone-50/60 p-4">
                {active.messages.length === 0 ? (
                  <p className="py-10 text-center text-sm text-stone-500">
                    No messages yet. Say hello and confirm the delivery details.
                  </p>
                ) : (
                  active.messages.map((message) => {
                    const mine = message.from_id === user.id;
                    return (
                      <div
                        key={message.id}
                        className={`flex ${mine ? "justify-end" : "justify-start"}`}
                      >
                        <div
                          className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-sm shadow-sm ${
                            mine
                              ? "rounded-br-md bg-brand-700 text-white"
                              : "rounded-bl-md bg-white text-stone-800 ring-1 ring-stone-200"
                          }`}
                        >
                          <p className="whitespace-pre-wrap break-words">{message.messages}</p>
                          <p
                            className={`mt-1 text-right text-[10px] ${
                              mine ? "text-brand-100/80" : "text-stone-400"
                            }`}
                          >
                            {timeLabel(message.time_stamp)}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={endRef} />
              </div>

              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void handleSend();
                }}
                className="flex items-end gap-2 border-t border-stone-100 p-3"
              >
                <Textarea
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder={`Message ${displayName(active.user)}…`}
                  className="min-h-[44px] max-h-32 flex-1 resize-none py-2.5"
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      void handleSend();
                    }
                  }}
                />
                <Button type="submit" loading={sending} disabled={!draft.trim()}>
                  <Send size={15} /> Send
                </Button>
              </form>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center p-6">
              <EmptyState
                icon={<MessageCircle size={22} />}
                title="Select a conversation"
                description="Pick a buyer or manager from the list, or start a new message."
                action={
                  <Button size="sm" onClick={() => setComposeOpen(true)}>
                    <Plus size={14} /> New message
                  </Button>
                }
              />
            </div>
          )}
        </Card>
      </div>

      <Modal
        open={composeOpen}
        onClose={() => setComposeOpen(false)}
        title="New message"
        description="Choose a counterparty and start the conversation."
        footer={
          <>
            <Button variant="outline" onClick={() => setComposeOpen(false)} disabled={composeSending}>
              Cancel
            </Button>
            <Button onClick={handleCompose} loading={composeSending}>
              <Send size={15} /> Send message
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {composeError ? <Alert tone="error">{composeError}</Alert> : null}
          <Field label="Recipient" required>
            <Select value={composeTo} onChange={(event) => setComposeTo(event.target.value)}>
              <option value="">Choose a contact</option>
              {contacts.map((contact) => (
                <option key={contact.id} value={contact.id}>
                  {displayName(contact)} · {ROLE_SHORT_LABELS[contact.role]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Message" required>
            <Textarea
              value={composeText}
              onChange={(event) => setComposeText(event.target.value)}
              placeholder="Good day! I would like to confirm the delivery schedule…"
            />
          </Field>
        </div>
      </Modal>
    </div>
  );
}

function buildPlaceholder(id: number, users: User[]): Conversation | null {
  const user = users.find((item) => item.id === id);
  if (!user) return null;
  return {
    user,
    messages: [],
    last: {
      id: 0,
      from_id: id,
      to_id: id,
      messages: "No messages yet",
      time_stamp: null,
    },
    unread: 0,
  };
}
