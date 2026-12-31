'use client';

import { useState } from 'react';
import { Upload, Loader2 } from 'lucide-react';
import { uploadsApi } from '@/services/api';

interface FileUploadInputProps {
  label: string;
  value: string;
  onChange: (url: string) => void;
  accept?: string;
  placeholder?: string;
}

export default function FileUploadInput({
  label,
  value,
  onChange,
  accept = 'image/*,application/pdf,video/*',
  placeholder = 'https://... or upload a file',
}: FileUploadInputProps) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const data = await uploadsApi.uploadFile(file);
      const uploadedUrl = data?.url || data?.data?.url || data?.fileUrl;
      if (!uploadedUrl) throw new Error('Upload did not return a file URL.');
      onChange(uploadedUrl);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'File upload failed.');
    } finally {
      e.target.value = '';
      setUploading(false);
    }
  };

  return (
    <div>
      <label className="block text-xs font-semibold text-slate-700 mb-1">{label}</label>
      <div className="flex gap-2">
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer transition-colors">
          {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
          {uploading ? 'Uploading...' : 'Upload'}
          <input type="file" accept={accept} onChange={handleFileChange} disabled={uploading} className="hidden" />
        </label>
      </div>
      {error && <p className="mt-1 text-xs text-red-700" role="alert">{error}</p>}
    </div>
  );
}
