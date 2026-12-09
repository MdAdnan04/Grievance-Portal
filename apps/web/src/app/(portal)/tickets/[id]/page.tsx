'use client';

import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useTicket, useCitizenVerification, useUpdateTicket } from '@/hooks/use-api';
import { useRole } from '@/hooks/use-role';
import { StatusBadge, PriorityBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PageLoader } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/empty-state';
import { toast } from '@/lib/toast';
import { formatDateTime, formatRelativeTime } from '@/lib/utils';
import type { TicketStatus } from '@/types';

const STATUS_OPTIONS: TicketStatus[] = [
  'SUBMITTED', 'ROUTED', 'TRIAGE_QUEUE', 'ASSIGNED', 'IN_PROGRESS',
  'PENDING_FIELD_PROOF', 'PENDING_CITIZEN_VERIFICATION', 'DISPUTED', 'CLOSED', 'CANCELLED',
];

export default function TicketDetailPage() {
  const params = useParams();
  const id = params.id as string;
  const router = useRouter();
  const { isCitizen, canManage } = useRole();
  const { data, isLoading } = useTicket(id);
  const verify = useCitizenVerification();
  const update = useUpdateTicket();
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
    verify.mutate(
      { id, data: { vote: 'approve' } },
      {
        onSuccess: () => toast.success('Verification recorded', 'Thank you for confirming the fix.'),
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
          <div className="flex items-center gap-2">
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

        {canManage && (
          <div className="pt-4 border-t border-secondary-200">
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
            <div className="flex gap-2">
              <Button size="sm" onClick={handleApprove} loading={verify.isPending}>
                Yes, it\u2019s fixed
              </Button>
              <Button variant="outline" size="sm" onClick={() => setShowDispute(true)}>
                No, still an issue
              </Button>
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