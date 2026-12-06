'use client';
import { AppProvider } from '@/components/store';
import { Shell } from '@/components/Shell';
import { ToastProvider } from '@/components/ui';
import { ProfileProvider } from '@/components/profile';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <ToastProvider><AppProvider><ProfileProvider><Shell>{children}</Shell></ProfileProvider></AppProvider></ToastProvider>;
}
