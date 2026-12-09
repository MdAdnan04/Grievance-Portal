import { useState, useCallback, useRef, useEffect } from 'react';

interface MediaFile {
  file: File;
  preview: string;
  id: string;
  type: 'image' | 'video' | 'audio';
  progress: number;
  uploaded: boolean;
  error?: string;
}

interface UseMediaCaptureOptions {
  maxFiles?: number;
  maxFileSize?: number;
  allowedTypes?: string[];
  requireLiveCapture?: boolean;
}

export function useMediaCapture(options: UseMediaCaptureOptions = {}) {
  const {
    maxFiles = 5,
    maxFileSize = 50 * 1024 * 1024,
    allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', 'audio/mpeg', 'audio/wav'],
    requireLiveCapture = false,
  } = options;

  const [files, setFiles] = useState<MediaFile[]>([]);
  const [isCapturing, setIsCapturing] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const facingModeRef = useRef<'user' | 'environment'>('environment');

  const validateFile = useCallback((file: File): string | null => {
    if (!allowedTypes.includes(file.type)) {
      return `File type ${file.type} not allowed`;
    }
    if (file.size > maxFileSize) {
      return `File size exceeds ${maxFileSize / (1024 * 1024)}MB limit`;
    }
    return null;
  }, [allowedTypes, maxFileSize]);

  const addFile = useCallback((file: File) => {
    const error = validateFile(file);
    if (error) return { success: false, error };

    if (files.length >= maxFiles) {
      return { success: false, error: `Maximum ${maxFiles} files allowed` };
    }

    const id = crypto.randomUUID();
    const preview = URL.createObjectURL(file);
    const type = file.type.startsWith('image/') ? 'image' : file.type.startsWith('video/') ? 'video' : 'audio';

    const mediaFile: MediaFile = {
      file,
      preview,
      id,
      type,
      progress: 0,
      uploaded: false,
    };

    setFiles(prev => [...prev, mediaFile]);
    return { success: true, id };
  }, [files.length, maxFiles, validateFile]);

  const removeFile = useCallback((id: string) => {
    setFiles(prev => {
      const file = prev.find(f => f.id === id);
      if (file) URL.revokeObjectURL(file.preview);
      return prev.filter(f => f.id !== id);
    });
  }, []);

  const updateProgress = useCallback((id: string, progress: number) => {
    setFiles(prev => prev.map(f => f.id === id ? { ...f, progress } : f));
  }, []);

  const markUploaded = useCallback((id: string) => {
    setFiles(prev => prev.map(f => f.id === id ? { ...f, progress: 100, uploaded: true } : f));
  }, []);

  const markError = useCallback((id: string, error: string) => {
    setFiles(prev => prev.map(f => f.id === id ? { ...f, error } : f));
  }, []);

  const clearFiles = useCallback(() => {
    files.forEach(f => URL.revokeObjectURL(f.preview));
    setFiles([]);
  }, [files]);

  const startCamera = useCallback(async (facingMode: 'user' | 'environment' = 'environment') => {
    try {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
      }

      facingModeRef.current = facingMode;
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      setIsCapturing(true);
      return true;
    } catch (error) {
      console.error('Camera access error:', error);
      return false;
    }
  }, []);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsCapturing(false);
  }, []);

  const capturePhoto = useCallback((): string | null => {
    if (!videoRef.current || !isCapturing) return null;

    const canvas = document.createElement('canvas');
    const video = videoRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.drawImage(video, 0, 0);
    return canvas.toDataURL('image/jpeg', 0.9);
  }, [isCapturing]);

  const capturePhotoBlob = useCallback((): Promise<Blob | null> => {
    return new Promise((resolve) => {
      const dataUrl = capturePhoto();
      if (!dataUrl) return resolve(null);

      fetch(dataUrl)
        .then(res => res.blob())
        .then(blob => resolve(blob))
        .catch(() => resolve(null));
    });
  }, [capturePhoto]);

  const switchCamera = useCallback(async () => {
    const newFacingMode = facingModeRef.current === 'environment' ? 'user' : 'environment';
    return startCamera(newFacingMode);
  }, [startCamera]);

  const getVideoRef = useCallback(() => videoRef, []);

  const pickFromGallery = useCallback(async (accept: string = allowedTypes.join(',')): Promise<File[]> => {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = accept;
      input.multiple = true;
      if (requireLiveCapture) {
        input.setAttribute('capture', 'environment');
      }
      
      input.onchange = (e) => {
        const target = e.target as HTMLInputElement;
        const selectedFiles = Array.from(target.files || []);
        resolve(selectedFiles);
      };
      
      input.click();
    });
  }, [allowedTypes, requireLiveCapture]);

  useEffect(() => {
    return () => {
      stopCamera();
      files.forEach(f => URL.revokeObjectURL(f.preview));
    };
  }, [stopCamera, files]);

  return {
    files,
    isCapturing,
    videoRef: getVideoRef(),
    addFile,
    removeFile,
    updateProgress,
    markUploaded,
    markError,
    clearFiles,
    startCamera,
    stopCamera,
    capturePhoto,
    capturePhotoBlob,
    switchCamera,
    pickFromGallery,
    facingMode: facingModeRef.current,
  };
}

export function useImageCompression() {
  const compressImage = useCallback(
    (file: File, maxWidth = 1920, maxHeight = 1080, quality = 0.85): Promise<Blob> => {
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let { width, height } = img;

          if (width > maxWidth || height > maxHeight) {
            const ratio = Math.min(maxWidth / width, maxHeight / height);
            width *= ratio;
            height *= ratio;
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) return reject(new Error('Canvas context not available'));

          ctx.drawImage(img, 0, 0, width, height);
          canvas.toBlob(
            (blob) => (blob ? resolve(blob) : reject(new Error('Compression failed'))),
            'image/jpeg',
            quality
          );
        };
        img.onerror = () => reject(new Error('Image load failed'));
        img.src = URL.createObjectURL(file);
      });
    },
    []
  );

  return { compressImage };
}