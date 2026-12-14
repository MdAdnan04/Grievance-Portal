'use client';

import { useState } from 'react';
import { useCaptcha, useCompleteProfile } from '@/hooks/use-api';
import { useAuthStore } from '@/lib/stores';
import { setUser as persistUser } from '@/lib/auth-storage';
import { toast } from '@/lib/toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { User } from '@/types';

export function isProfileComplete(user: User | null | undefined): boolean {
  if (!user) return true;
  if (user.role !== 'CITIZEN') return true;
  return Boolean(
    user.username &&
      user.email &&
      user.dateOfBirth &&
      user.location &&
      user.state &&
      user.district &&
      user.city &&
      user.pinCode
  );
}

export function CompleteProfileModal() {
  const user = useAuthStore((s) => s.user);
  const accessToken = useAuthStore((s) => s.accessToken);
  const refreshToken = useAuthStore((s) => s.refreshToken);
  const setAuth = useAuthStore((s) => s.setAuth);

  const [form, setForm] = useState({
    username: user?.username ?? '',
    email: user?.email ?? '',
    dateOfBirth: user?.dateOfBirth ? user.dateOfBirth.slice(0, 10) : '',
    location: user?.location ?? '',
    state: user?.state ?? '',
    district: user?.district ?? '',
    city: user?.city ?? '',
    pinCode: user?.pinCode ?? '',
    captchaAnswer: '',
  });

  const { data: captcha, refetch: refreshCaptcha, isFetching: loadingCaptcha } = useCaptcha();
  const completeProfile = useCompleteProfile();

  if (!user || isProfileComplete(user)) {
    return null;
  }

  const updateField = (field: keyof typeof form, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleDetectGps = () => {
    if (!navigator.geolocation) {
      toast.error('Geolocation unavailable', 'Your browser does not support GPS location.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`;
        updateField('location', form.location ? `${form.location} (${coords})` : `GPS: ${coords}`);
        toast.success('Location detected', 'GPS coordinates added to your location field.');
      },
      () => {
        toast.error('Location blocked', 'Please allow location access or type your address.');
      }
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!captcha?.captchaId) {
      toast.error('CAPTCHA missing', 'Please wait for CAPTCHA to load and try again.');
      return;
    }

    completeProfile.mutate(
      { ...form, captchaId: captcha.captchaId },
      {
        onSuccess: ({ user: updatedUser }) => {
          if (accessToken && refreshToken) {
            setAuth(updatedUser, accessToken, refreshToken);
          }
          persistUser(updatedUser);
          toast.success('Registration complete', 'Your profile details have been saved.');
        },
        onError: (err: any) => {
          const detailMsg = err?.response?.data?.details?.[0]?.message;
          toast.error('Could not save profile', detailMsg || err?.response?.data?.error || err.message);
          updateField('captchaAnswer', '');
          refreshCaptcha();
        },
      }
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-secondary-900/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-xl bg-white rounded-2xl border border-secondary-200 shadow-xl p-6 sm:p-8 my-8">
        <div className="mb-5">
          <span className="inline-block rounded-full bg-amber-100 text-amber-800 text-xs font-semibold px-3 py-1 mb-2">
            Action Required
          </span>
          <h2 className="text-xl font-bold text-secondary-900">Complete Your Registration</h2>
          <p className="text-sm text-secondary-500 mt-1">
            Your phone ({user.phone}) is verified. Please fill in your remaining details to
            continue.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Username"
              placeholder="john_doe"
              value={form.username}
              onChange={(e) => updateField('username', e.target.value)}
              required
            />
            <Input
              label="Email"
              type="email"
              placeholder="you@example.com"
              value={form.email}
              onChange={(e) => updateField('email', e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Date of Birth"
              type="date"
              value={form.dateOfBirth}
              onChange={(e) => updateField('dateOfBirth', e.target.value)}
              required
            />
            <Input
              label="PIN Code"
              placeholder="560038"
              value={form.pinCode}
              onChange={(e) => updateField('pinCode', e.target.value.replace(/\D/g, '').slice(0, 6))}
              required
            />
          </div>

          <div className="flex items-end gap-2">
            <div className="flex-1">
              <Input
                label="Location (Street / Locality)"
                placeholder="12 MG Road, Indiranagar"
                value={form.location}
                onChange={(e) => updateField('location', e.target.value)}
                required
              />
            </div>
            <Button type="button" variant="outline" onClick={handleDetectGps}>
              Use GPS
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Input
              label="State"
              placeholder="Karnataka"
              value={form.state}
              onChange={(e) => updateField('state', e.target.value)}
              required
            />
            <Input
              label="District"
              placeholder="Bengaluru Urban"
              value={form.district}
              onChange={(e) => updateField('district', e.target.value)}
              required
            />
            <Input
              label="City"
              placeholder="Bengaluru"
              value={form.city}
              onChange={(e) => updateField('city', e.target.value)}
              required
            />
          </div>

          <div className="rounded-xl border border-secondary-200 bg-secondary-50 p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              {captcha?.svg ? (
                <img
                  src={`data:image/svg+xml;utf8,${encodeURIComponent(captcha.svg)}`}
                  alt="CAPTCHA challenge"
                  className="h-14 rounded-lg border border-secondary-200 bg-white"
                />
              ) : (
                <div className="h-14 w-44 rounded-lg bg-secondary-200 animate-pulse" />
              )}
              <Button
                type="button"
                variant="outline"
                onClick={() => refreshCaptcha()}
                loading={loadingCaptcha}
              >
                Refresh
              </Button>
            </div>
            <Input
              label="Enter CAPTCHA"
              placeholder="Type the 5 characters above"
              value={form.captchaAnswer}
              onChange={(e) => updateField('captchaAnswer', e.target.value.toUpperCase().slice(0, 5))}
              required
            />
          </div>

          <Button type="submit" className="w-full" loading={completeProfile.isPending}>
            Save &amp; Complete Registration
          </Button>
        </form>
      </div>
    </div>
  );
}
