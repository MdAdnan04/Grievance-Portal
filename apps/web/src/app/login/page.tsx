'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { useSendOtp, useVerifyOtp } from '@/hooks/use-api';
import { useAuthStore } from '@/lib/stores';
import { setTokens, setUser } from '@/lib/auth-storage';
import { toast } from '@/lib/toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { isProfileComplete } from '@/components/complete-profile-modal';

export default function LoginPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const setAuth = useAuthStore((s) => s.setAuth);
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');

  const sendOtp = useSendOtp();
  const verifyOtp = useVerifyOtp();

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    sendOtp.mutate(
      { phone, purpose: 'login' },
      {
        onSuccess: () => {
          toast.success('Code sent', `Enter the 6-digit code sent to ${phone}`);
          setStep('code');
        },
        onError: (err: any) => {
          toast.error('Failed to send code', err?.response?.data?.error || err.message);
        },
      }
    );
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    verifyOtp.mutate(
      { phone, code, purpose: 'login' },
      {
        onSuccess: (data: any) => {
          const { user, accessToken, refreshToken } = data;
          queryClient.clear();
          setAuth(user, accessToken, refreshToken);
          setTokens(accessToken, refreshToken);
          setUser(user);
          if (!isProfileComplete(user)) {
            toast.warning('Complete registration', 'Please fill in your address, date of birth, and profile details.');
          } else {
            toast.success('Welcome', `Signed in as ${user.name}`);
          }
          router.replace('/');
        },
        onError: (err: any) => {
          toast.error('Verification failed', err?.response?.data?.error || err.message);
        },
      }
    );
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-primary-50 to-secondary-100 px-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="h-14 w-14 rounded-2xl bg-primary-600 text-white flex items-center justify-center font-bold text-2xl mx-auto mb-4">
            C
          </div>
          <h1 className="text-2xl font-bold text-secondary-900">Civic Portal</h1>
          <p className="text-sm text-secondary-500 mt-1">
            Report issues, track progress, hold your city accountable.
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-secondary-200 shadow-soft p-8">
          {step === 'phone' ? (
            <form onSubmit={handleSendOtp} className="space-y-4">
              <Input
                label="Phone number"
                type="tel"
                placeholder="+1 555 123 4567"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
                autoFocus
              />
              <Button type="submit" className="w-full" loading={sendOtp.isPending}>
                Send verification code
              </Button>
            </form>
          ) : (
            <form onSubmit={handleVerify} className="space-y-4">
              <Input
                label="Verification code"
                placeholder="000000"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                required
                autoFocus
                className="text-center text-2xl tracking-widest"
              />
              <Button type="submit" className="w-full" loading={verifyOtp.isPending}>
                Verify & sign in
              </Button>
              <button
                type="button"
                onClick={() => {
                  setStep('phone');
                  setCode('');
                }}
                className="w-full text-sm text-secondary-500 hover:text-secondary-700"
              >
                Use a different number
              </button>
            </form>
          )}

          <div className="mt-6 pt-5 border-t border-secondary-200 text-center text-sm text-secondary-600">
            New user?{' '}
            <Link href="/register" className="font-medium text-primary-600 hover:text-primary-700">
              Create an account
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}