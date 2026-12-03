"use client";

import { useState } from "react";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useAsync } from "@/shared/hooks/use-async";
import { getErrorMessage } from "@/shared/api/client";
import { createNotification, deleteNotification, listNotifications } from "@/shared/api/resources";
import { dateLabel, displayName } from "@/shared/lib/format";
import { PageHeader } from "@/shared/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Field, Input, Select, Textarea } from "@/shared/ui/input";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { EmptyState } from "@/shared/ui/empty-state";
import { Modal } from "@/shared/ui/modal";
import { Bell, Plus, RefreshCw, Trash } from "@/shared/ui/icons";

export function NotificationsAdminView() {
  const { user, isStaff } = useAuth();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [type, setType] = useState("announcement");
  const [body, setBody] = useState("");
  const [userId, setUserId] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const { data, loading, error, refetch, setData } = useAsync(() => listNotifications({ all: 1 }), []);

  if (!user) return null;
  if (!isStaff) return <div className="space-y-4"><PageHeader eyebrow="Administration" title="Notifications" /><Alert tone="warning" title="Staff access required">Only administrators and assistants can manage notifications.</Alert></div>;
  if (loading && !data) return <PageLoading label="Loading notifications..." />;

  async function submit() {
    if (!title.trim()) return;
    setSaving(true);
    try {
      const n = await createNotification({ type, title: title.trim(), body: body.trim() || null, user_id: userId ? Number(userId) : null });
      setData((prev) => [n, ...(prev ?? [])]);
      setOpen(false); setTitle(""); setBody(""); setUserId(""); setType("announcement");
      toast({ title: "Notification created", variant: "success" });
    } catch (e) { toast({ title: "Could not create", description: getErrorMessage(e), variant: "error" }); }
    finally { setSaving(false); }
  }

  async function remove(id: number) {
    if (!window.confirm("Delete this notification?")) return;
    setBusyId(id);
    try { await deleteNotification(id); setData((prev) => (prev ?? []).filter((n) => n.id !== id)); toast({ title: "Deleted", variant: "success" }); }
    catch (e) { toast({ title: "Could not delete", description: getErrorMessage(e), variant: "error" }); }
    finally { setBusyId(null); }
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Administration" title="Shared notifications" description="Create broadcast or user-specific notifications."
        actions={<><Button variant="outline" size="sm" onClick={refetch}><RefreshCw size={14} /> Refresh</Button><Button size="sm" onClick={() => setOpen(true)}><Plus size={14} /> New notification</Button></>} />
      {error ? <Alert tone="error" title="Could not load">{error}</Alert> : null}
      <Card>
        <CardHeader><CardTitle>Notifications</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {(data ?? []).length === 0 ? <EmptyState icon={<Bell size={22} />} title="No notifications" description="Create a notification to inform users." /> : (data ?? []).map((n) => (
            <div key={n.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-stone-200 p-3.5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-stone-900">{n.title}</p><Badge tone={n.user_id ? "blue" : "emerald"}>{n.user_id ? `User #${n.user_id}` : "Shared"}</Badge><Badge tone="stone">{n.type}</Badge></div>
                {n.body ? <p className="mt-1 text-sm text-stone-600">{n.body}</p> : null}
                <p className="mt-1 text-xs text-stone-400">{dateLabel(n.created_at)}{n.creator ? ` · by ${displayName(n.creator)}` : ""}</p>
              </div>
              <Button size="sm" variant="ghost" className="text-red-600 hover:bg-red-50" loading={busyId === n.id} onClick={() => remove(n.id)}><Trash size={14} /></Button>
            </div>
          ))}
        </CardContent>
      </Card>

      <Modal open={open} onClose={() => !saving && setOpen(false)} title="Create notification"
        footer={<><Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button><Button onClick={submit} loading={saving}><Plus size={15} /> Create</Button></>}>
        <div className="space-y-4">
          <Field label="Type"><Select value={type} onChange={(e) => setType(e.target.value)}><option value="announcement">Announcement</option><option value="system">System</option><option value="alert">Alert</option><option value="info">Info</option></Select></Field>
          <Field label="Title" required><Input value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          <Field label="Body"><Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} /></Field>
          <Field label="Target user ID (optional)" hint="Leave empty to broadcast to all users."><Input value={userId} onChange={(e) => setUserId(e.target.value)} placeholder="e.g. 42" /></Field>
        </div>
      </Modal>
    </div>
  );
}
