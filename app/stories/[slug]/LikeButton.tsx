"use client";

import React, { useState, useEffect } from "react";
import { Heart } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const supabase = createClient();

interface LikeButtonProps {
  storyId: number;
  initialLikes: number;
  userId?: string | null;
  initialHasLiked: boolean;
  variant: "inline" | "floating";
}

export default function LikeButton({
  storyId,
  initialLikes,
  userId,
  initialHasLiked,
  variant,
}: LikeButtonProps) {
  const [likes, setLikes] = useState(initialLikes);
  const [hasLiked, setHasLiked] = useState(initialHasLiked);
  const [isLiking, setIsLiking] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
    if (!userId) {
      try {
        if (localStorage.getItem(`gyanhub_like_${storyId}`)) setHasLiked(true);
      } catch {
        // The reader still works when the browser blocks local storage.
      }
    }
  }, [storyId, userId]);

  useEffect(() => {
    const handleSync = (e: Event) => {
      const custom = e as CustomEvent<{
        storyId: number;
        likes: number;
        hasLiked: boolean;
        pending: boolean;
        failed: boolean;
      }>;
      if (custom.detail?.storyId === storyId) {
        setLikes(custom.detail.likes);
        setHasLiked(custom.detail.hasLiked);
        setIsLiking(custom.detail.pending);
        setSaveFailed(custom.detail.failed);
      }
    };
    window.addEventListener("sync-likes", handleSync);
    return () => window.removeEventListener("sync-likes", handleSync);
  }, [storyId]);

  const handleLike = async () => {
    if (isLiking) return;
    const newHasLiked = !hasLiked;
    const newLikes = Math.max(0, newHasLiked ? likes + 1 : likes - 1);
    const key = `gyanhub_like_${storyId}`;
    // Both controls must agree while a write is in flight and after a failed save.
    const sync = (pending: boolean, failed = false) => {
      window.dispatchEvent(new CustomEvent("sync-likes", {
        detail: {
          storyId, pending, failed,
          likes: failed ? likes : newLikes,
          hasLiked: failed ? hasLiked : newHasLiked,
        },
      }));
    };
    sync(true);
    let savedId: string | undefined;
    try {
      if (newHasLiked) {
        const payload: { story_id: number; user_id?: string } = { story_id: storyId };
        if (userId) payload.user_id = userId;
        const { data, error } = await supabase.from("story_likes").insert(payload).select("id").single();
        if (error || data?.id == null) throw new Error("Like unavailable");
        savedId = String(data.id);
      } else {
        const localId = userId ? null : localStorage.getItem(key);
        if (!userId && !localId) throw new Error("Like unavailable");
        const removal = supabase.from("story_likes").delete({ count: "exact" }).eq("story_id", storyId);
        const { error, count } = await (userId ? removal.eq("user_id", userId) : removal.eq("id", localId));
        if (error || count === 0) throw new Error("Unlike unavailable");
      }
    } catch {
      sync(false, true);
      return;
    }
    sync(false);
    if (!userId) {
      try {
        if (savedId) localStorage.setItem(key, savedId);
        else localStorage.removeItem(key);
      } catch {
        // A blocked browser cache cannot undo a confirmed server write.
      }
    }
  };

  if (!isMounted) {
    return <span className="inline-block h-9 w-16" aria-hidden="true" />;
  }

  return (
    <button
      type="button"
      onClick={handleLike}
      disabled={isLiking}
      aria-pressed={hasLiked}
      aria-label={hasLiked ? `Unlike story (${likes} likes)` : `Like story (${likes} likes)`}
      className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
        variant === "floating" ? "shadow-sm" : ""
      } ${
        hasLiked
          ? "border-[#FECACA] bg-[#FEE2E2] text-[#991B1B]"
          : "border-[#DCE3ED] bg-white text-[#111827] hover:bg-[#F7F9FC]"
      }`}
    >
      <Heart
        className={`h-4 w-4 ${hasLiked ? "fill-current" : ""}`}
        aria-hidden="true"
      />
      <span className="gh-num">{likes.toLocaleString("en-NP")}</span>
      {saveFailed && <span role="status" className="text-[#991B1B]">Not saved</span>}
    </button>
  );
}
