"use client";

import { useMemo } from "react";
import { createStore } from "@/lib/stores/create-store";
import { CHANNELS, REQUIRED_CHANNELS, channelList, eventById, eventsFor, type Channel, type NotificationEvent, type NotificationRole } from "@/lib/config/notification-events";
import { COMPANY_NOTIFICATION_DEFAULTS, IN_APP_NOTIFICATIONS, USER_NOTIFICATION_PREFS, notificationRoleOf, userFacts, type CompanyNotificationDefaults, type InAppNotification, type RoutingRule, type UserNotificationPrefs } from "@/lib/seed/notifications";
import { USERS } from "@/lib/seed/users";
import type { PropertyCode } from "@/lib/types";

// Notification preferences, with saved and draft copies so the Settings page
// can show unsaved changes and discard them. Same useSyncExternalStore
// pattern as the other stores; state resets on reload.

export const userPrefsStore = createStore<Record<string, UserNotificationPrefs>>(USER_NOTIFICATION_PREFS);
export const myDraftStore = createStore<UserNotificationPrefs | null>(null);
export const companyStore = createStore<CompanyNotificationDefaults>(COMPANY_NOTIFICATION_DEFAULTS);
export const companyDraftStore = createStore<CompanyNotificationDefaults | null>(null);
export const inboxStore = createStore<InAppNotification[]>(IN_APP_NOTIFICATIONS);

export function resetNotificationStores() {
  userPrefsStore.reset();
  myDraftStore.reset();
  companyStore.reset();
  companyDraftStore.reset();
  inboxStore.reset();
}

// --- Effective channel state ---------------------------------------------------

export type CellState = { checked: boolean; disabled: boolean; locked: boolean; reason?: string };

export function companyRequires(company: CompanyNotificationDefaults, role: NotificationRole, eventId: string): boolean {
  return (company.requiredByCompany[role] ?? []).includes(eventId);
}

/** Why a channel can't be used by anyone right now, if it can't. */
export function channelBlock(company: CompanyNotificationDefaults, channel: Channel): string | undefined {
  if (!company.allowedChannels[channel]) return `${channelName(channel)} is turned off for Hotelify Group by an admin.`;
  if (channel === "teams" && !company.teams.connected) return "Not connected. An admin connects Microsoft Teams in Company defaults.";
  if (channel === "slack" && !company.slack.connected) return "Not connected. An admin connects Slack in Company defaults.";
  return undefined;
}

function channelName(c: Channel) {
  return { email: "Email", sms: "SMS", push: "Push", slack: "Slack", teams: "Microsoft Teams", inApp: "In-app" }[c];
}

export function cellState(prefs: Pick<UserNotificationPrefs, "channels">, company: CompanyNotificationDefaults, role: NotificationRole, event: NotificationEvent, channel: Channel): CellState {
  const requiredLock = REQUIRED_CHANNELS.includes(channel) && (event.required || companyRequires(company, role, event.id));
  if (requiredLock) return { checked: true, disabled: true, locked: true, reason: event.required ? "Required. This notice can't be turned off." : "Required by Hotelify Group" };
  const block = channelBlock(company, channel);
  if (block) return { checked: false, disabled: true, locked: false, reason: block };
  return { checked: !!prefs.channels[event.id]?.[channel], disabled: false, locked: false };
}

/** Channels a user actually receives an event on. */
export function channelsFor(userId: string, eventId: string, prefsByUser = userPrefsStore.getState(), company = companyStore.getState()): Channel[] {
  const user = USERS.find((u) => u.id === userId);
  const prefs = prefsByUser[userId];
  if (!user || !prefs) return [];
  const role = notificationRoleOf(user.role);
  const event = eventById(eventId);
  return CHANNELS.filter((c) => cellState(prefs, company, role, event, c).checked);
}

/** "Sent by email, push and in-app." */
export function sentByText(userId: string, eventId: string): string {
  const ch = channelsFor(userId, eventId);
  return ch.length ? `Sent by ${channelList(ch)}.` : "";
}

export function eventsForUser(userId: string): NotificationEvent[] {
  const user = USERS.find((u) => u.id === userId)!;
  return eventsFor(user, userFacts(userId));
}

// --- My notifications: draft and save ------------------------------------------

export function useMyPrefs(userId: string) {
  const all = userPrefsStore.useStore();
  const draft = myDraftStore.useStore();
  const saved = all[userId];
  const current = draft ?? saved;
  const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(saved);
  return { saved, current, dirty };
}

export function editMyPrefs(userId: string, fn: (p: UserNotificationPrefs) => UserNotificationPrefs) {
  const base = myDraftStore.getState() ?? userPrefsStore.getState()[userId];
  myDraftStore.setState(fn(structuredClone(base)));
}

export function setMyChannel(userId: string, eventId: string, channel: Channel, on: boolean) {
  editMyPrefs(userId, (p) => ({ ...p, channels: { ...p.channels, [eventId]: { ...p.channels[eventId], [channel]: on } } }));
}

export function saveMyPrefs(userId: string) {
  const draft = myDraftStore.getState();
  if (!draft) return;
  userPrefsStore.setState((all) => ({ ...all, [userId]: { ...draft, customized: true } }));
  myDraftStore.setState(null);
}

export function discardMyPrefs() {
  myDraftStore.setState(null);
}

// --- Company defaults -------------------------------------------------------------

export function useCompanyDefaults() {
  const saved = companyStore.useStore();
  const draft = companyDraftStore.useStore();
  const current = draft ?? saved;
  return { saved, current, dirty: !!draft && JSON.stringify(draft) !== JSON.stringify(saved) };
}

export function editCompany(fn: (c: CompanyNotificationDefaults) => CompanyNotificationDefaults) {
  const base = companyDraftStore.getState() ?? companyStore.getState();
  companyDraftStore.setState(fn(structuredClone(base)));
}

export function saveCompany() {
  const draft = companyDraftStore.getState();
  if (!draft) return;
  companyStore.setState(draft);
  companyDraftStore.setState(null);
}

export function discardCompany() {
  companyDraftStore.setState(null);
}

/** Users of a role who haven't changed their preferences, and those who have. */
export function roleUsers(role: NotificationRole) {
  const prefs = userPrefsStore.getState();
  const users = USERS.filter((u) => notificationRoleOf(u.role) === role && u.status === "active");
  return { untouched: users.filter((u) => !prefs[u.id]?.customized), customized: users.filter((u) => prefs[u.id]?.customized) };
}

/** Copies a role's defaults to its users who haven't customized. Saves company defaults first. */
export function applyRoleDefaults(role: NotificationRole): number {
  saveCompany();
  const company = companyStore.getState();
  const { untouched } = roleUsers(role);
  userPrefsStore.setState((all) => {
    const next = { ...all };
    for (const u of untouched) next[u.id] = { ...next[u.id], channels: { ...next[u.id].channels, ...structuredClone(company.defaultsByRole[role]) } };
    return next;
  });
  return untouched.length;
}

export function addRoutingRule(kind: "slack" | "teams", rule: Omit<RoutingRule, "id">) {
  companyStore.setState((c) => {
    const list = kind === "slack" ? c.slackRouting : c.teamsRouting;
    const id = `${kind === "slack" ? "SR" : "TR"}-${list.length + 1}`;
    return kind === "slack" ? { ...c, slackRouting: [...c.slackRouting, { ...rule, id }] } : { ...c, teamsRouting: [...list, { ...rule, id }] };
  });
}

export function setRoutingActive(kind: "slack" | "teams", id: string, active: boolean) {
  companyStore.setState((c) => (kind === "slack" ? { ...c, slackRouting: c.slackRouting.map((r) => (r.id === id ? { ...r, active } : r)) } : { ...c, teamsRouting: (c.teamsRouting).map((r) => (r.id === id ? { ...r, active } : r)) }));
}

// --- In-app notifications ---------------------------------------------------------

function inScope(scope: "all" | PropertyCode[], code: PropertyCode | null) {
  return scope === "all" || code === null || scope.includes(code);
}

/** The bell: in-app notifications the user's preferences let through (required events always). */
export function useBellNotifications(userId: string) {
  const inbox = inboxStore.useStore();
  const prefs = userPrefsStore.useStore();
  const company = companyStore.useStore();
  return useMemo(() => {
    const mine = prefs[userId];
    if (!mine) return [];
    const visible = new Set(eventsForUser(userId).map((e) => e.id));
    return inbox
      .filter((n) => visible.has(n.eventId) && inScope(mine.propertyScope, n.propertyCode) && channelsFor(userId, n.eventId, prefs, company).includes("inApp"))
      .sort((a, b) => b.at.localeCompare(a.at));
  }, [inbox, prefs, company, userId]);
}

export function markAllRead() {
  inboxStore.setState((ns) => ns.map((n) => ({ ...n, read: true })));
}

export function markRead(id: string) {
  inboxStore.setState((ns) => ns.map((n) => (n.id === id ? { ...n, read: true } : n)));
}
