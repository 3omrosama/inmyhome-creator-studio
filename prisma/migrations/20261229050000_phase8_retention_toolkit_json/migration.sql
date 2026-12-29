-- Phase 8 Part 7: Additive, non-destructive column to store vendored yt-retention (retention.py) CSV analysis
ALTER TABLE "YouTubeVideoRetentionReport"
  ADD COLUMN IF NOT EXISTS "toolkitAnalysisJson" JSONB;
