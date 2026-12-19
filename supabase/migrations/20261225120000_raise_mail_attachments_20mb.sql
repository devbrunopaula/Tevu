-- Raise mail compose attachment limit to 20 MB (matches app validation and signed direct uploads).
UPDATE storage.buckets
SET file_size_limit = 20971520
WHERE id = 'mail-attachments';