'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { X, CheckCircle2, Loader2, AlertCircle, FileText, Lock } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface NewStoryModalProps {
  userId: string;
  storyId?: string;
}

export default function NewStoryModal({ userId, storyId }: NewStoryModalProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [saveStatus, setSaveStatus] = useState<'Idle' | 'Saving...' | 'Saved to Drafts' | 'Error'>('Idle');
  const [isLocked, setIsLocked] = useState(false);
  const [currentStoryId, setCurrentStoryId] = useState<string | undefined>(storyId);
  const [isLoading, setIsLoading] = useState(true);

  const [formData, setFormData] = useState({
    title: '',
    category: '',
    excerpt: '',
    content: '',
  });

  const [dirty, setDirty] = useState(false);

  const handleClose = useCallback(() => {
    router.push('/stories/dashboard');
  }, [router]);

  // Open as native modal dialog for true keyboard focus trap & Escape handling
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) {
      dialog.showModal();
    }
    const onCancel = (e: Event) => {
      e.preventDefault();
      handleClose();
    };
    dialog.addEventListener('cancel', onCancel);
    return () => {
      dialog.removeEventListener('cancel', onCancel);
      if (dialog.open) dialog.close();
    };
  }, [handleClose]);

  // 1. Initialize Story (Fetch existing OR create new blank draft)
  useEffect(() => {
    let isMounted = true;

    async function initializeStory() {
      if (storyId) {
        const { data } = await supabase
          .from('gyanhub_stories')
          .select('id,title,category,excerpt,content,status,is_approved,featured')
          .eq('id', storyId)
          .eq('author_id', userId)
          .single();

        if (data && isMounted) {
          setFormData({
            title: data.title || '',
            category: data.category || '',
            excerpt: data.excerpt || '',
            content: data.content || '',
          });
          setIsLocked(data.status !== 'draft' || data.is_approved !== false || data.featured !== false);
        } else if (isMounted) {
          setIsLocked(true);
          setSaveStatus('Error');
        }
      } else {
        setSaveStatus('Saving...');
        const { data } = await supabase
          .from('gyanhub_stories')
          .insert({
            author_id: userId,
            status: 'draft',
            title: '',
            content: '',
          })
          .select('id')
          .single();

        if (data && isMounted) {
          setCurrentStoryId(data.id);
          setSaveStatus('Saved to Drafts');
          window.history.replaceState(null, '', `?action=edit&storyId=${data.id}`);
        } else if (isMounted) {
          setIsLocked(true);
          setSaveStatus('Error');
        }
      }
      if (isMounted) setIsLoading(false);
    }

    initializeStory();

    return () => {
      isMounted = false;
    };
  }, [storyId, userId]);

  // 2. Auto-Save Logic (Debounced)
  useEffect(() => {
    if (!dirty || isLocked || !currentStoryId || isLoading) return;

    setSaveStatus('Saving...');

    let active = true;
    const timer = setTimeout(async () => {
      const { error } = await supabase
        .from('gyanhub_stories')
        .update({
          title: formData.title,
          category: formData.category,
          excerpt: formData.excerpt,
          content: formData.content,
          updated_at: new Date().toISOString(),
        })
        .eq('id', currentStoryId)
        .eq('author_id', userId)
        .eq('status', 'draft')
        .select('id')
        .single();

      if (!active) return;
      if (error) {
        setSaveStatus('Error');
        console.error('Auto-save error:', error);
      } else {
        setDirty(false);
        setSaveStatus('Saved to Drafts');
      }
    }, 1500);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [dirty, formData, currentStoryId, isLocked, isLoading, userId]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setDirty(true);
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  return (
    <dialog
      ref={dialogRef}
      aria-modal="true"
      aria-labelledby="story-editor-heading"
      className="print:hidden m-auto w-[min(960px,calc(100vw-24px))] max-h-[90dvh] rounded-2xl border border-[#DCE3ED] bg-white p-0 text-[#111827] shadow-[0_24px_64px_rgba(18,50,107,0.22)] backdrop:bg-[#0D2350]/55"
    >
      <div className="flex max-h-[90dvh] flex-col overflow-hidden">
        {/* Sticky Header */}
        <header className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-[#DCE3ED] bg-white px-5 py-3.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#DCE3ED] bg-[#EEF4FD] text-[#12326B]">
              {isLocked ? <Lock className="h-5 w-5" aria-hidden="true" /> : <FileText className="h-5 w-5" aria-hidden="true" />}
            </div>
            <div className="min-w-0">
              <h2 id="story-editor-heading" className="truncate text-base font-bold text-[#111827]">
                {isLocked ? 'Story (read-only)' : 'Story draft editor'}
              </h2>
              <div role="status" aria-live="polite" className="mt-0.5 flex items-center gap-1.5">
                {saveStatus === 'Saving...' && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2563C9]" aria-hidden="true" />
                )}
                {saveStatus === 'Saved to Drafts' && (
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#166534]" aria-hidden="true" />
                )}
                {saveStatus === 'Error' && (
                  <AlertCircle className="h-3.5 w-3.5 text-[#B91C1C]" aria-hidden="true" />
                )}
                <span
                  className={`text-xs font-semibold ${
                    saveStatus === 'Error' ? 'text-[#B91C1C]' : 'text-[#5B6472]'
                  }`}
                >
                  {saveStatus === 'Error' ? 'Draft unavailable or unsaved' : isLocked ? 'Read-only · edits disabled' : saveStatus}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Close editor"
            className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg border border-[#DCE3ED] bg-white px-3.5 text-sm font-semibold text-[#111827] transition-colors hover:bg-[#F7F9FC]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            <span>Close</span>
          </button>
        </header>

        {/* Scrollable Body */}
        <div
          className="flex-1 overflow-y-auto bg-[#F7F9FC] px-5 py-6 sm:px-8 sm:py-8"
          style={{ paddingBottom: 'max(24px, env(safe-area-inset-bottom))' }}
        >
          {isLoading ? (
            <div className="flex min-h-[320px] flex-col items-center justify-center text-[#5B6472]">
              <Loader2 className="mb-3 h-7 w-7 animate-spin text-[#12326B]" aria-hidden="true" />
              <p className="text-sm font-semibold">Loading story workspace…</p>
            </div>
          ) : (
            <div className="mx-auto flex max-w-3xl flex-col gap-5">
              {isLocked && (
                <div
                  role="note"
                  className="flex items-start gap-3 rounded-xl border border-[#FDE68A] bg-[#FEF3C7] p-4 text-[#92400E]"
                >
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                  <div>
                    <h3 className="text-sm font-bold">This story cannot be edited here</h3>
                    <p className="mt-1 text-sm leading-relaxed">
                      Only your own unapproved drafts can be edited. Return to your stories or contact the editorial team.
                    </p>
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <label htmlFor="story-title" className="text-sm font-semibold text-[#111827]">
                  Title
                </label>
                <input
                  id="story-title"
                  type="text"
                  name="title"
                  value={formData.title}
                  onChange={handleChange}
                  disabled={isLocked}
                  placeholder="Enter a clear headline for your story"
                  className="w-full rounded-lg border border-[#DCE3ED] bg-white px-4 py-3 text-xl font-bold text-[#111827] placeholder:font-normal placeholder:text-[#6B7280] focus:border-[#2563C9] disabled:bg-[#F3F4F6] disabled:text-[#4B5563]"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="story-category" className="text-sm font-semibold text-[#111827]">
                    Category
                  </label>
                  <input
                    id="story-category"
                    type="text"
                    name="category"
                    value={formData.category}
                    onChange={handleChange}
                    disabled={isLocked}
                    placeholder="e.g. Civil Engineering, GIS"
                    className="min-h-[48px] w-full rounded-lg border border-[#DCE3ED] bg-white px-4 py-2.5 text-base text-[#111827] placeholder:text-[#6B7280] focus:border-[#2563C9] disabled:bg-[#F3F4F6] disabled:text-[#4B5563] sm:text-sm"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="story-excerpt" className="text-sm font-semibold text-[#111827]">
                    Short summary
                  </label>
                  <input
                    id="story-excerpt"
                    type="text"
                    name="excerpt"
                    value={formData.excerpt}
                    onChange={handleChange}
                    disabled={isLocked}
                    placeholder="One-sentence summary shown on story cards"
                    className="min-h-[48px] w-full rounded-lg border border-[#DCE3ED] bg-white px-4 py-2.5 text-base text-[#111827] placeholder:text-[#6B7280] focus:border-[#2563C9] disabled:bg-[#F3F4F6] disabled:text-[#4B5563] sm:text-sm"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="story-content" className="text-sm font-semibold text-[#111827]">
                  Article content
                </label>
                <textarea
                  id="story-content"
                  name="content"
                  rows={14}
                  value={formData.content}
                  onChange={handleChange}
                  disabled={isLocked}
                  placeholder="Write your article here. Drafts save automatically after you pause typing."
                  className="min-h-[320px] w-full rounded-xl border border-[#DCE3ED] bg-white p-4 text-base leading-relaxed text-[#111827] placeholder:text-[#6B7280] focus:border-[#2563C9] disabled:bg-[#F3F4F6] disabled:text-[#4B5563]"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
