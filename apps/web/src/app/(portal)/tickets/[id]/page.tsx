'use client';

import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useTicket, useCitizenVerification, useUpdateTicket, useAdminCloseTicket } from '@/hooks/use-api';
import { useRole } from '@/hooks/use-role';
import { useAuthStore } from '@/lib/stores';
import { StatusBadge, PriorityBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PageLoader } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/empty-state';
import { toast } from '@/lib/toast';
import { formatDateTime, formatRelativeTime } from '@/lib/utils';
import type { TicketStatus } from '@/types';

const STATUS_OPTIONS: TicketStatus[] = [
  'SUBMITTED', 'ROUTED', 'TRIAGE_QUEUE', 'ASSIGNED', 'IN_PROGRESS',
  'PENDING_FIELD_PROOF', 'PENDING_CITIZEN_VERIFICATION', 'DISPUTED', 'CANCELLED',
];

export default function TicketDetailPage() {
  const params = useParams();
  const id = params.id as string;
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const { isCitizen, canManage } = useRole();
  const { data, isLoading } = useTicket(id);
  const verify = useCitizenVerification();
  const adminClose = useAdminCloseTicket();
  const update = useUpdateTicket();
  const [closureCodeInput, setClosureCodeInput] = useState('');
  const [overrideCodeInput, setOverrideCodeInput] = useState('');
  const [disputeReason, setDisputeReason] = useState('');
  const [showDispute, setShowDispute] = useState(false);

  if (isLoading) return <PageLoader />;
  if (!data) {
    return (
      <div className="card">
        <EmptyState title="Ticket not found" description="This ticket may have been removed." />
      </div>
    );
  }

  const ticket = data;
  const canVerify = isCitizen && ticket.status === 'PENDING_CITIZEN_VERIFICATION';

  const handleApprove = () => {
    if (closureCodeInput.length !== 4) {
      toast.error('4-digit code required', 'Please enter your 4-digit closure code.');
      return;
    }
    verify.mutate(
      { id, data: { vote: 'approve', closureCode: closureCodeInput } },
      {
        onSuccess: () => {
          toast.success('Ticket closed', 'Thank you for confirming with your 4-digit code.');
          setClosureCodeInput('');
        },
        onError: (err: any) => toast.error('Failed', err?.response?.data?.error || err.message),
      }
    );
  };

  const handleAdminClose = () => {
    if (overrideCodeInput.length !== 4) {
      toast.error('4-digit code required', 'Please enter the 4-digit admin override code.');
      return;
    }
    adminClose.mutate(
      { id, overrideCode: overrideCodeInput },
      {
        onSuccess: () => {
          toast.success('Ticket closed by override', 'Ticket has been closed.');
          setOverrideCodeInput('');
        },
        onError: (err: any) => toast.error('Failed', err?.response?.data?.error || err.message),
      }
    );
  };

  const handleDispute = () => {
    verify.mutate(
      { id, data: { vote: 'dispute', reason: disputeReason || undefined } },
      {
        onSuccess: () => {
          toast.success('Dispute filed', 'The issue has been reopened.');
          setShowDispute(false);
        },
        onError: (err: any) => toast.error('Failed', err?.response?.data?.error || err.message),
      }
    );
  };

  const handleStatusChange = (status: TicketStatus) => {
    update.mutate(
      { id, data: { status } },
      {
        onSuccess: () => toast.success('Status updated'),
        onError: (err: any) => toast.error('Failed', err?.response?.data?.error || err.message),
      }
    );
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <button
        onClick={() => router.back()}
        className="text-sm text-secondary-500 hover:text-secondary-700 flex items-center gap-1"
      >
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
        </svg>
        Back
      </button>

      <div className="card card-body space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <p className="text-xs text-secondary-400">#{ticket.ticketNumber}</p>
            <h1 className="text-xl font-bold text-secondary-900 mt-1">{ticket.title}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {ticket.isRepeated && (
              <span className="inline-flex items-center rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-medium text-purple-800">
                Repeated Issue
              </span>
            )}
            {ticket.matchedKeyword && (
              <span className="inline-flex items-center rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-medium text-rose-800">
                Hazard: {ticket.matchedKeyword}
              </span>
            )}
            <PriorityBadge priority={ticket.priority} />
            <StatusBadge status={ticket.status} />
          </div>
        </div>

        {ticket.description && (
          <p className="text-sm text-secondary-600 whitespace-pre-wrap">{ticket.description}</p>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-secondary-200">
          <Detail label="Department" value={ticket.department?.name || 'Unassigned'} />
          <Detail label="Category" value={ticket.category?.name || '—'} />
          <Detail label="Reported" value={formatRelativeTime(ticket.createdAt)} />
          <Detail
            label="SLA due"
            value={ticket.slaDueAt ? formatDateTime(ticket.slaDueAt) : '—'}
          />
        </div>

        {ticket.status === 'CLOSED' && (
          <div
            className={`rounded-lg border px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 ${
              ticket.closedByOverride
                ? 'border-amber-200 bg-amber-50'
                : 'border-emerald-200 bg-emerald-50'
            }`}
          >
            <div>
              <p
                className={`text-sm font-semibold ${
                  ticket.closedByOverride ? 'text-amber-900' : 'text-emerald-900'
                }`}
              >
                {ticket.closedByOverride
                  ? 'Ticket closed by Admin (override)'
                  : isCitizen || (user?.id && user.id === ticket.closedById)
                    ? 'Ticket closed by you'
                    : 'Ticket closed by user'}
              </p>
              <p
                className={`text-xs mt-0.5 ${
                  ticket.closedByOverride ? 'text-amber-800' : 'text-emerald-800'
                }`}
              >
                {ticket.closedByOverride
                  ? isCitizen
                    ? 'This ticket was closed by an administrator using the override code after the verification window expired.'
                    : `Closed by ${ticket.closedBy?.name || 'Admin'} using the 4-digit admin override code.`
                  : isCitizen || (user?.id && user.id === ticket.closedById)
                    ? 'You closed this ticket using your 4-digit verification code.'
                    : `Closed by ${ticket.closedBy?.name || 'the citizen'} from the user end using their 4-digit verification code.`}
              </p>
            </div>
            {ticket.closedAt && (
              <span
                className={`text-xs font-medium whitespace-nowrap ${
                  ticket.closedByOverride ? 'text-amber-700' : 'text-emerald-700'
                }`}
              >
                {formatDateTime(ticket.closedAt)}
              </span>
            )}
          </div>
        )}

        {isCitizen && ticket.closureCode && ticket.status !== 'CLOSED' && (
          <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-sky-900 uppercase tracking-wide">
                Your 4-Digit Closure Code
              </p>
              <p className="text-xs text-sky-700 mt-0.5">
                Keep this private. Enter it below once the work is fixed to close this ticket.
              </p>
            </div>
            <span className="font-mono text-2xl font-bold tracking-widest text-sky-900 bg-white px-3 py-1 rounded border border-sky-200">
              {ticket.closureCode}
            </span>
          </div>
        )}

        {canManage && (
          <div className="pt-4 border-t border-secondary-200 space-y-4">
            <div>
              <label className="label">Update status</label>
              <select
                className="input sm:max-w-xs"
                value={ticket.status}
                onChange={(e) => handleStatusChange(e.target.value as TicketStatus)}
              >
                {STATUS_OPTIONS.map((s) => (
                  <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>
                ))}
              </select>
            </div>

            {ticket.status === 'PENDING_CITIZEN_VERIFICATION' && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 space-y-3">
                <h3 className="text-sm font-semibold text-amber-900">Admin Closure Lock</h3>
                {!ticket.adminOverrideUnlocked ? (
                  <p className="text-xs text-amber-800">
                    Waiting for citizen to enter their 4-digit closure code. Admin override
                    unlocks{' '}
                    {ticket.overrideUnlockAt
                      ? `on ${formatDateTime(ticket.overrideUnlockAt)}`
                      : 'after 48 hours'}
                    .
                  </p>
                ) : (
                  <div className="space-y-3">
                    <p className="text-xs text-amber-900">
                      Citizen did not verify within the window. Your 4-digit admin override code:{' '}
                      <strong className="font-mono text-base bg-white px-2 py-0.5 rounded border border-amber-300">
                        {ticket.adminOverrideCode}
                      </strong>
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="Enter 4-digit code"
                        value={overrideCodeInput}
                        onChange={(e) => setOverrideCodeInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        className="input w-44 text-center font-mono tracking-widest"
                      />
                      <Button
                        size="sm"
                        onClick={handleAdminClose}
                        loading={adminClose.isPending}
                      >
                        Close with Override Code
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {ticket.media && ticket.media.length > 0 && (
        <div className="card card-body">
          <h2 className="text-sm font-semibold text-secondary-900 mb-3">Photos & media</h2>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
            {ticket.media.map((m) => (
              <div key={m.id} className="rounded-lg overflow-hidden border border-secondary-200 bg-secondary-50 aspect-square flex items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`https://placehold.co/300x300/e2e8f0/64748b?text=${m.type}`}
                  alt=""
                  className="h-full w-full object-cover"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {canVerify && (
        <div className="card card-body space-y-3 border-primary-200 bg-primary-50/40">
          <h2 className="text-sm font-semibold text-secondary-900">Verify the fix</h2>
          <p className="text-sm text-secondary-600">
            The department has marked this issue as resolved. Please confirm whether the problem is fixed.
          </p>
          {showDispute ? (
            <div className="space-y-3">
              <textarea
                className="input min-h-[80px]"
                placeholder="Tell us what is still wrong..."
                value={disputeReason}
                onChange={(e) => setDisputeReason(e.target.value)}
              />
              <div className="flex gap-2">
                <Button variant="danger" size="sm" onClick={handleDispute} loading={verify.isPending}>
                  Submit dispute
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setShowDispute(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Enter 4-digit code"
                  value={closureCodeInput}
                  onChange={(e) => setClosureCodeInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  className="input w-44 text-center font-mono tracking-widest"
                />
                <Button size="sm" onClick={handleApprove} loading={verify.isPending}>
                  Verify &amp; Close Ticket
                </Button>
                <Button variant="outline" size="sm" onClick={() => setShowDispute(true)}>
                  No, still an issue
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {ticket.fieldProofs && ticket.fieldProofs.length > 0 && (
        <div className="card card-body">
          <h2 className="text-sm font-semibold text-secondary-900 mb-3">Field proofs</h2>
          <div className="space-y-3">
            {ticket.fieldProofs.map((fp) => (
              <div key={fp.id} className="flex items-center justify-between rounded-lg border border-secondary-200 px-4 py-3">
                <div>
                  <p className="text-sm text-secondary-700">Captured by {fp.crew?.name || 'crew'}</p>
                  <p className="text-xs text-secondary-400">
                    {formatDateTime(fp.capturedAt)} · {Math.round(fp.distanceFromTicketMeters)}m away
                  </p>
                </div>
                <span className="badge badge-secondary">{fp.verificationResult || 'PENDING'}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {ticket.reporters && ticket.reporters.length > 0 && (
        <div className="card card-body">
          <h2 className="text-sm font-semibold text-secondary-900 mb-3">
            Reporters ({ticket.reporters.length})
          </h2>
          <div className="flex flex-wrap gap-2">
            {ticket.reporters.map((r) => (
              <span key={r.id} className="badge badge-secondary">
                {r.user?.name || 'Citizen'}
                {r.isOriginalReporter ? ' (original)' : ''}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-secondary-400">{label}</p>
      <p className="text-sm font-medium text-secondary-800 mt-0.5">{value}</p>
    </div>
  );
}