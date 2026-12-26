-- UP
ALTER TABLE books
  ADD COLUMN IF NOT EXISTS content_note text;

UPDATE books SET content_note = 'suicide attempts, grief'
  WHERE owner_id IS NULL AND lower(title) = 'a man called ove';
UPDATE books SET content_note = 'violence, suicide'
  WHERE owner_id IS NULL AND lower(title) = 'the silent patient';
UPDATE books SET content_note = 'illness, death'
  WHERE owner_id IS NULL AND lower(title) IN ('when breath becomes air', 'tuesdays with morrie');
UPDATE books SET content_note = 'war, persecution'
  WHERE owner_id IS NULL AND lower(title) = 'the diary of a young girl';
UPDATE books SET content_note = 'violence, abuse'
  WHERE owner_id IS NULL AND lower(title) IN ('educated', 'born a crime');
UPDATE books SET content_note = 'violence, alcohol or abuse'
  WHERE owner_id IS NULL AND lower(title) IN ('gone girl', 'the girl on the train');
UPDATE books SET content_note = 'violent death'
  WHERE owner_id IS NULL AND lower(title) = 'of mice and men';

-- DOWN
-- ALTER TABLE books DROP COLUMN IF EXISTS content_note;
