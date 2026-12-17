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
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
    if (!userId) {
      const localLikeId = localStorage.getItem(`gyanhub_like_${storyId}`);
      if (localLikeId) setHasLiked(true);
    }
  }, [storyId, userId]);

  useEffect(() => {
    const handleSync = (e: Event) => {
      const custom = e as CustomEvent<{
        storyId: number;
        likes: number;
        hasLiked: boolean;
      }>;
      if (custom.detail?.storyId === storyId) {
        setLikes(custom.detail.likes);
        setHasLiked(custom.detail.hasLiked);
      }
    };
    window.addEventListener("sync-likes", handleSync);
    return () => window.removeEventListener("sync-likes", handleSync);
  }, [storyId]);

  const handleLike = async () => {
    if (isLiking) return;
    setIsLiking(true);

    const newHasLiked = !hasLiked;
    const newLikes = Math.max(0, newHasLiked ? likes + 1 : likes - 1);

    setHasLiked(newHasLiked);
    setLikes(newLikes);
    window.dispatchEvent(
      new CustomEvent("sync-likes", {
        detail: { storyId, likes: newLikes, hasLiked: newHasLiked },
      })
    );

    if (newHasLiked) {
      const payload: { story_id: number; user_id?: string } = { story_id: storyId };
      if (userId) payload.user_id = userId;
      const { data } = await supabase
        .from("story_likes")
        .insert(payload)
        .select("id")
        .single();
      if (!userId && data) {
        localStorage.setItem(`gyanhub_like_${storyId}`, data.id.toString());
      }
    } else if (userId) {
      await supabase.from("story_likes").delete().match({ story_id: storyId, user_id: userId });
    } else {
      const localLikeId = localStorage.getItem(`gyanhub_like_${storyId}`);
      if (localLikeId) {
        await supabase.from("story_likes").delete().eq("id", localLikeId);
        localStorage.removeItem(`gyanhub_like_${storyId}`);
      }
    }

    setIsLiking(false);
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
    </button>
  );
}
