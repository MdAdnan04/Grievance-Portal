'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { useCaptcha, useRegister, useVerifyOtp } from '@/hooks/use-api';
import { useAuthStore } from '@/lib/stores';
import { setTokens, setUser } from '@/lib/auth-storage';
import { toast } from '@/lib/toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function RegisterPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const setAuth = useAuthStore((s) => s.setAuth);

  const [step, setStep] = useState<'form' | 'otp'>('form');
  const [form, setForm] = useState({
    username: '',
    phone: '',
    email: '',
    dateOfBirth: '',
    location: '',
    state: '',
    district: '',
    city: '',
    pinCode: '',
    captchaAnswer: '',
  });
  const [otp, setOtp] = useState('');

  const { data: captcha, refetch: refreshCaptcha, isFetching: loadingCaptcha } = useCaptcha();
  const registerMutation = useRegister();
  const verifyOtp = useVerifyOtp();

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

  const handleRegister = (e: React.FormEvent) => {
    e.preventDefault();
    if (!captcha?.captchaId) {
      toast.error('CAPTCHA missing', 'Please wait for CAPTCHA to load and try again.');
      return;
    }

    registerMutation.mutate(
      {
        ...form,
        captchaId: captcha.captchaId,
      },
      {
        onSuccess: () => {
          toast.success('OTP sent', `Enter the 6-digit code sent to ${form.phone}`);
          setStep('otp');
        },
        onError: (err: any) => {
          toast.error('Registration failed', err?.response?.data?.error || err.message);
          updateField('captchaAnswer', '');
          refreshCaptcha();
        },
      }
    );
  };

  const handleVerifyOtp = (e: React.FormEvent) => {
    e.preventDefault();
    verifyOtp.mutate(
      { phone: form.phone, code: otp, purpose: 'register' },
      {
        onSuccess: (data: any) => {
          const { user, accessToken, refreshToken } = data;
          queryClient.clear();
          setAuth(user, accessToken, refreshToken);
          setTokens(accessToken, refreshToken);
          setUser(user);
          toast.success('Account created', `Welcome, ${user.username || user.name}!`);
          router.replace('/');
        },
        onError: (err: any) => {
          toast.error('Verification failed', err?.response?.data?.error || err.message);
        },
      }
    );
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-primary-50 to-secondary-100 px-4 py-10">
      <div className="w-full max-w-xl">
        <div className="text-center mb-6">
          <div className="h-12 w-12 rounded-2xl bg-primary-600 text-white flex items-center justify-center font-bold text-xl mx-auto mb-3">
            C
          </div>
          <h1 className="text-2xl font-bold text-secondary-900">Create Citizen Account</h1>
          <p className="text-sm text-secondary-500 mt-1">
            Register to report civic issues and verify municipal resolutions.
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-secondary-200 shadow-soft p-6 sm:p-8">
          {step === 'form' ? (
            <form onSubmit={handleRegister} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Username"
                  placeholder="john_doe"
                  value={form.username}
                  onChange={(e) => updateField('username', e.target.value)}
                  required
                />
                <Input
                  label="Phone Number"
                  type="tel"
                  placeholder="+919876543210"
                  value={form.phone}
                  onChange={(e) => updateField('phone', e.target.value)}
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Email"
                  type="email"
                  placeholder="you@example.com"
                  value={form.email}
                  onChange={(e) => updateField('email', e.target.value)}
                  required
                />
                <Input
                  label="Date of Birth"
                  type="date"
                  value={form.dateOfBirth}
                  onChange={(e) => updateField('dateOfBirth', e.target.value)}
                  required
                />
              </div>

              <div>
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
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="City"
                  placeholder="Bengaluru"
                  value={form.city}
                  onChange={(e) => updateField('city', e.target.value)}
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

              <Button type="submit" className="w-full" loading={registerMutation.isPending}>
                Register &amp; Send OTP
              </Button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <p className="text-sm text-secondary-600">
                Enter the 6-digit verification code sent to <strong>{form.phone}</strong>.
              </p>
              <Input
                label="Verification Code"
                placeholder="000000"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                required
                autoFocus
                className="text-center text-2xl tracking-widest"
              />
              <Button type="submit" className="w-full" loading={verifyOtp.isPending}>
                Verify OTP &amp; Complete Registration
              </Button>
              <button
                type="button"
                onClick={() => {
                  setStep('form');
                  setOtp('');
                  refreshCaptcha();
                }}
                className="w-full text-sm text-secondary-500 hover:text-secondary-700"
              >
                Back to registration form
              </button>
            </form>
          )}

          <div className="mt-6 pt-5 border-t border-secondary-200 text-center text-sm text-secondary-600">
            Already have an account?{' '}
            <Link href="/login" className="font-medium text-primary-600 hover:text-primary-700">
              Sign in
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
