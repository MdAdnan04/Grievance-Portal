'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import axios from 'axios';
import { useCreateTicket } from '@/hooks/use-api';
import { api } from '@/lib/api';
import { useLocation } from '@/hooks/use-location';
import { useMediaCapture } from '@/hooks/use-media';
import { toast } from '@/lib/toast';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';

const LocationPickerMap = dynamic(() => import('@/components/map/location-picker-map'), {
  ssr: false,
  loading: () => (
    <div className="h-64 flex items-center justify-center bg-secondary-100 rounded-lg">
      <Spinner />
    </div>
  ),
});

export default function NewTicketPage() {
  const router = useRouter();
  const { requestLocation } = useLocation();
  const media = useMediaCapture({ maxFiles: 5 });
  const createTicket = useCreateTicket();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [coords, setCoords] = useState<{ latitude: number; longitude: number; accuracy?: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [showMapPicker, setShowMapPicker] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleLocate = async () => {
    setLocating(true);
    try {
      const c = await requestLocation();
      setCoords(c);
      toast.success('Location captured', `Accuracy: ${Math.round(c.accuracy || 0)}m`);
    } catch (err: any) {
      toast.error('Location failed', err.message);
    } finally {
      setLocating(false);
    }
  };

  const uploadMedia = async (ticketId: string): Promise<string[]> => {
    const ids: string[] = [];
    for (const f of media.files) {
      const { uploadUrl, s3Key, bucket } = await api.post<any>('/tickets/media/presigned-url', {
        fileName: f.file.name,
        mimeType: f.file.type,
        type: 'media',
      });
      await axios.put(uploadUrl, f.file, {
        headers: { 'Content-Type': f.file.type },
        onUploadProgress: (e) => {
          if (e.total) media.updateProgress(f.id, Math.round((e.loaded * 100) / e.total));
        },
      });
      const { mediaId } = await api.post<any>('/tickets/media/upload-complete', {
        s3Key,
        bucket,
        fileName: f.file.name,
        mimeType: f.file.type,
        fileSize: f.file.size,
        ticketId,
        isFieldProof: false,
        isLiveCapture: f.file.type.startsWith('image/'),
      });
      ids.push(mediaId);
      media.markUploaded(f.id);
    }
    return ids;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!coords) {
      toast.error('Location required', 'Please capture your location before submitting.');
      return;
    }
    setSubmitting(true);
    try {
      const res: any = await createTicket.mutateAsync({
        title,
        description: description || undefined,
        location: coords,
      });
      const createdTicket = res?.ticket || res;

      if (media.files.length) {
        await uploadMedia(createdTicket.id);
      }

      toast.success('Ticket submitted', `Your ticket #${createdTicket.ticketNumber} has been created.`);
      router.replace(`/tickets/${createdTicket.id}`);
    } catch (err: any) {
      const msg = err?.response?.data?.error || err?.message || 'Failed to submit ticket';
      toast.error('Submission failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-secondary-900">Report an issue</h1>
        <p className="text-sm text-secondary-500 mt-1">
          Describe the problem and add your location so we can route it to the right department.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="card card-body space-y-5">
        <Input
          label="Title"
          placeholder="e.g. Pothole on Main Street near 5th Ave"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
        />
        <Textarea
          label="Description"
          placeholder="Add more details about the issue..."
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />

        <div>
          <label className="label">Location</label>
          {coords ? (
            <div className="flex items-center justify-between gap-3 rounded-lg bg-success-50 border border-success-500/20 px-4 py-3">
              <div className="flex items-center gap-3">
                <svg className="h-5 w-5 text-success-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
                <div className="text-sm">
                  <p className="text-secondary-700">
                    {coords.latitude.toFixed(5)}, {coords.longitude.toFixed(5)}
                  </p>
                  {coords.accuracy != null && (
                    <p className="text-xs text-secondary-500">Accuracy ~{Math.round(coords.accuracy)}m</p>
                  )}
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowMapPicker((v) => !v)}
              >
                {showMapPicker ? 'Hide map' : 'Change on map'}
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={handleLocate} loading={locating}>
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 12.414M17.657 16.657L12 22.314M17.657 16.657A8 8 0 1112 4a8 8 0 015.657 12.657z" />
                </svg>
                Use my current location
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowMapPicker((v) => !v)}
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
                </svg>
                {showMapPicker ? 'Hide map' : 'Pick on map'}
              </Button>
            </div>
          )}

          {showMapPicker && (
            <div className="mt-3 space-y-2">
              <p className="text-xs text-secondary-500">
                Click anywhere on the map to set the issue location.
              </p>
              <div className="h-64 rounded-lg overflow-hidden border border-secondary-200">
                <LocationPickerMap
                  value={coords}
                  onChange={(c) => {
                    setCoords(c);
                    toast.success('Location selected', `${c.latitude.toFixed(5)}, ${c.longitude.toFixed(5)}`);
                  }}
                />
              </div>
            </div>
          )}
        </div>

        <div>
          <label className="label">Photos / videos (optional)</label>
          <input
            type="file"
            accept="image/*,video/*"
            multiple
            capture="environment"
            onChange={(e) => {
              Array.from(e.target.files || []).forEach((f) => media.addFile(f));
            }}
            className="block w-full text-sm text-secondary-600 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-primary-50 file:text-primary-700 hover:file:bg-primary-100"
          />
          {media.files.length > 0 && (
            <div className="grid grid-cols-3 gap-3 mt-3">
              {media.files.map((f) => (
                <div key={f.id} className="relative rounded-lg overflow-hidden border border-secondary-200 bg-secondary-50">
                  {f.type === 'image' ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={f.preview} alt="" className="h-24 w-full object-cover" />
                  ) : (
                    <div className="h-24 flex items-center justify-center text-secondary-400 text-xs">
                      {f.type}
                    </div>
                  )}
                  {f.progress > 0 && f.progress < 100 && (
                    <div className="absolute bottom-0 left-0 right-0 h-1 bg-secondary-200">
                      <div className="h-full bg-primary-600" style={{ width: `${f.progress}%` }} />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => media.removeFile(f.id)}
                    className="absolute top-1 right-1 h-6 w-6 rounded-full bg-secondary-900/60 text-white text-xs"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="ghost" onClick={() => router.back()}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting}>
            Submit ticket
          </Button>
        </div>
      </form>
    </div>
  );
}