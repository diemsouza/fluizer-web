import type { Metadata } from "next";
import { cookies } from "next/headers";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";
import { AppHeader } from "@/src/components/app/app-header";
import { AppSidebar } from "@/src/components/app/app-sidebar";
import { AnalyticsIdentify } from "@/src/components/shared/AnalyticsIdentify";
import { SidebarProvider } from "@/src/components/ui/sidebar";
import { findPracticePillState } from "@/src/services/practice-pill-service";
import { requireAuth } from "@/src/lib/auth/current-user";
import {
  findActivitiesForList,
  findListActivityIdsByUser,
  findCurrentActivityByUser,
} from "@/src/repo/activities.repo";
import { PracticePillProvider } from "@/src/components/app/practice-pill-provider";
import { ReminderFlowProvider } from "@/src/components/app/reminder-flow-provider";
import { NewActivityProvider } from "@/src/components/app/new-activity-provider";
import { ProfileLevelProvider } from "@/src/components/app/profile-level-provider";
import { SupportFlowProvider } from "@/src/components/app/support-flow-provider";
import type { SupportReplyChannel } from "@/src/components/app/support-modal";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireAuth();
  const [
    activities,
    listActivityIds,
    current,
    practicePillState,
    cookieStore,
    locale,
    messages,
  ] = await Promise.all([
    findActivitiesForList(user.id),
    findListActivityIdsByUser(user.id),
    findCurrentActivityByUser(user.id),
    findPracticePillState(user),
    cookies(),
    getLocale(),
    getMessages(),
  ]);

  const defaultOpen = cookieStore.get("sidebar_state")?.value !== "false";
  const supportReplyChannel: SupportReplyChannel =
    !user.phone && user.email
      ? { kind: "email", email: user.email }
      : { kind: "whatsapp" };
  const scopedMessages = {
    common: messages.common,
    app: messages.app,
    pricing: messages.pricing,
    login: messages.login,
  };

  return (
    <NextIntlClientProvider locale={locale} messages={scopedMessages}>
      <AnalyticsIdentify userId={user.id} />
      <PracticePillProvider initialState={practicePillState}>
        <ReminderFlowProvider
          hasPhone={Boolean(user.phone)}
          dailyReminderEnabled={user.dailyReminderEnabled}
          dailyReminderTime={user.dailyReminderTime}
        >
          <SupportFlowProvider replyChannel={supportReplyChannel}>
            <ProfileLevelProvider initialLevel={user.level}>
              <NewActivityProvider>
                <SidebarProvider defaultOpen={defaultOpen}>
                  <div className="app-shell flex w-full overflow-hidden">
                    <AppSidebar
                      user={user}
                      activities={activities}
                      listActivityIds={listActivityIds}
                    />
                    <div className="relative flex min-w-0 flex-1 flex-col">
                      <AppHeader />
                      <main className="min-h-0 flex-1">{children}</main>
                    </div>
                  </div>
                </SidebarProvider>
              </NewActivityProvider>
            </ProfileLevelProvider>
          </SupportFlowProvider>
        </ReminderFlowProvider>
      </PracticePillProvider>
    </NextIntlClientProvider>
  );
}
