import React, { useState, useRef } from 'react';
import { FiPlus, FiTrash2, FiUpload, FiImage, FiLink, FiArrowLeft, FiArrowRight, FiLoader } from 'react-icons/fi';
import { uploadProductImage } from '../../services/productService';

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

/**
 * Image manager component for product images.
 * Supports multi-file drag & drop upload to Supabase Storage, URL input, and reordering.
 */
export default function ImageManager({ images = [], onChange, productId }) {
  const [urlInput, setUrlInput] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const fileInputRef = useRef(null);

  const handleAddUrl = () => {
    const url = urlInput.trim();
    if (!url) return;
    if (!url.startsWith('https://')) {
      setUploadError('Image URL must start with https://');
      return;
    }
    if (images.includes(url)) {
      setUploadError('This image URL is already added.');
      return;
    }
    setUploadError(null);
    onChange([...images, url]);
    setUrlInput('');
  };

  const handleRemoveImage = (index) => {
    onChange(images.filter((_, i) => i !== index));
  };

  const handleMoveImage = (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= images.length) return;
    const next = [...images];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };

  const uploadFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    setUploadError(null);

    for (const file of files) {
      if (!ALLOWED_TYPES.includes(file.type)) {
        setUploadError(`"${file.name}" is not a supported image (JPG, PNG, WebP, GIF).`);
        return;
      }
      if (file.size > MAX_FILE_SIZE) {
        setUploadError(`"${file.name}" is too large (${(file.size / 1024 / 1024).toFixed(1)}MB). Maximum is 5MB.`);
        return;
      }
    }

    setIsUploading(true);
    try {
      const uploadedUrls = await Promise.all(
        files.map((file) => uploadProductImage(file, productId))
      );
      onChange([...images, ...uploadedUrls]);
    } catch (err) {
      console.error('Image upload failed:', err);
      setUploadError(err.message || 'Upload failed. Check Supabase Storage configuration.');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleFileUpload = (e) => uploadFiles(e.target.files);

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (!isUploading && e.dataTransfer?.files?.length) {
      uploadFiles(e.dataTransfer.files);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <label className="text-xs font-bold text-brand-gray-700 uppercase tracking-wider block">
          Product Images {images.length > 0 && <span className="text-brand-gray-400 font-mono">({images.length})</span>}
        </label>
        {images.length > 1 && (
          <span className="text-[10px] text-brand-gray-400">
            First image is used as catalog thumbnail
          </span>
        )}
      </div>

      {/* Current Images Preview */}
      {images.length > 0 ? (
        <div className="flex flex-wrap gap-2.5">
          {images.map((img, index) => (
            <div
              key={`${img}-${index}`}
              className={`relative group w-24 h-24 border rounded-lg bg-brand-gray-50 overflow-hidden ${
                index === 0 ? 'border-brand-green-500 ring-1 ring-brand-green-200' : 'border-brand-gray-200'
              }`}
            >
              <img
                src={img}
                alt={`Product image ${index + 1}`}
                className="w-full h-full object-contain p-1.5"
                onError={(e) => { e.target.src = 'https://via.placeholder.com/80?text=Error'; }}
              />

              {/* Top controls */}
              <div className="absolute top-1 right-1 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                <button
                  type="button"
                  onClick={() => handleRemoveImage(index)}
                  className="p-1 bg-red-600 text-white rounded-full shadow cursor-pointer hover:bg-red-700"
                  title="Remove image"
                >
                  <FiTrash2 className="text-[10px]" />
                </button>
              </div>

              {/* Reorder arrows */}
              {images.length > 1 && (
                <div className="absolute top-1 left-1 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                  {index > 0 && (
                    <button
                      type="button"
                      onClick={() => handleMoveImage(index, -1)}
                      className="p-0.5 bg-brand-gray-900/80 text-white rounded cursor-pointer hover:bg-brand-gray-900"
                      title="Move left"
                    >
                      <FiArrowLeft className="text-[10px]" />
                    </button>
                  )}
                  {index < images.length - 1 && (
                    <button
                      type="button"
                      onClick={() => handleMoveImage(index, 1)}
                      className="p-0.5 bg-brand-gray-900/80 text-white rounded cursor-pointer hover:bg-brand-gray-900"
                      title="Move right"
                    >
                      <FiArrowRight className="text-[10px]" />
                    </button>
                  )}
                </div>
              )}

              <span className={`absolute bottom-0 left-0 right-0 text-white text-[9px] text-center py-0.5 font-mono ${
                index === 0 ? 'bg-brand-green-700/90 font-bold' : 'bg-brand-gray-900/60'
              }`}>
                {index === 0 ? 'Primary' : `#${index + 1}`}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex items-center gap-2 py-2.5 px-3 border border-dashed border-brand-gray-300 rounded bg-brand-gray-50 text-brand-gray-400 text-xs">
          <FiImage className="text-base" />
          <span>No images added yet</span>
        </div>
      )}

      {/* Add Image by URL */}
      <div className="flex gap-2">
        <div className="flex items-center gap-1.5 flex-1 border border-brand-gray-300 rounded overflow-hidden focus-within:border-brand-green-500 focus-within:ring-1 focus-within:ring-brand-green-500">
          <span className="px-2 text-brand-gray-400">
            <FiLink className="text-xs" />
          </span>
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddUrl())}
            placeholder="Paste image URL (https://...)"
            className="flex-1 py-1.5 pr-2 text-xs text-brand-gray-900 focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={handleAddUrl}
          disabled={!urlInput.trim()}
          className="px-3 py-1.5 bg-brand-gray-100 hover:bg-brand-gray-200 text-brand-gray-700 text-xs font-bold rounded transition-colors cursor-pointer disabled:opacity-40 flex items-center gap-1 shrink-0"
        >
          <FiPlus className="text-xs" />
          <span>Add URL</span>
        </button>
      </div>

      {/* Drag & Drop / Multi-file Upload */}
      <div
        onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setIsDragging(true); }}
        onDragLeave={(e) => { e.preventDefault(); e.stopPropagation(); setIsDragging(false); }}
        onDrop={handleDrop}
        className={`flex items-center justify-between gap-2 p-2.5 border border-dashed rounded-lg transition-colors ${
          isDragging
            ? 'border-brand-green-500 bg-brand-green-50/70'
            : 'border-brand-gray-300 bg-brand-gray-50/50 hover:border-brand-green-500'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={handleFileUpload}
          className="hidden"
          id="product-image-upload"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isUploading}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-brand-gray-300 hover:border-brand-green-500 text-brand-gray-700 hover:text-brand-green-700 text-xs font-bold rounded transition-colors cursor-pointer disabled:opacity-50 shadow-xs"
        >
          {isUploading ? <FiLoader className="text-xs animate-spin" /> : <FiUpload className="text-xs" />}
          <span>{isUploading ? 'Uploading...' : 'Upload or drop images'}</span>
        </button>
        <span className="text-[10px] text-brand-gray-400">JPG, PNG, WebP, GIF (max 5MB each)</span>
      </div>

      {uploadError && (
        <p className="text-[11px] text-red-600 bg-red-50 border border-red-200 rounded px-2 py-1">
          {uploadError}
        </p>
      )}
    </div>
  );
}
